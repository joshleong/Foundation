/** Windows packaging contracts, checked on every host without running an installer. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const file = (name: string) => new URL("../src-tauri/" + name, import.meta.url);
const read = (name: string) => readFileSync(file(name), "utf8");
const { bundle } = JSON.parse(read("tauri.windows.conf.json"));
const release = JSON.parse(read("tauri.release.conf.json")).bundle;
const nsis = { ...bundle.windows.nsis, ...release.windows?.nsis };
const wix = { ...bundle.windows.wix, ...release.windows?.wix };
const hooks = read(nsis.installerHooks).replace(/^\s*;.*$/gm, "");
const fragment = read("chatform.wxs").replace(/<!--[\s\S]*?-->/g, "");
const appId = "co.normallab.foundation.chatform";

function inOrder(source: string, ...parts: string[]) {
  let from = 0;
  for (const part of parts) {
    const at = source.indexOf(part, from);
    assert.ok(at >= 0, "Missing or out of order: " + part);
    from = at + part.length;
  }
}

test("Windows packages the ChatForm icon beside Foundation and keeps both installers in the release", () => {
  const base = JSON.parse(read("tauri.conf.json")).bundle;
  const targets = release.targets ?? bundle.targets ?? base.targets;
  assert.ok(targets === "all" || (targets.includes("nsis") && targets.includes("msi")));
  const resources = { ...base.resources, ...bundle.resources, ...release.resources };
  assert.equal(resources["icons/chatform.ico"], "chatform.ico");
  assert.equal(resources.server, "server", "Foundation still ships its own server");
  assert.equal(nsis.installerHooks, "chatform.nsh");
  assert.ok(wix.fragmentPaths.includes("chatform.wxs"));
  assert.ok(wix.featureRefs.includes("ChatFormShortcuts"));
  assert.ok(read("src/chat_identity.rs").split("#[cfg(test)]")[0].includes(appId));

  const icon = readFileSync(file("icons/chatform.ico"));
  assert.ok(!icon.equals(readFileSync(file("icons/icon.ico"))));
  assert.equal(icon.readUInt32LE(0), 0x00010000, "ICO file header");
  const sizes = new Set<number>();
  for (let i = 0; i < icon.readUInt16LE(4); i++) {
    const entry = 6 + i * 16;
    const bytes = icon.readUInt32LE(entry + 8);
    const offset = icon.readUInt32LE(entry + 12);
    assert.ok(bytes > 0 && offset + bytes <= icon.length, "complete icon frame");
    assert.equal(icon[entry], icon[entry + 1], "square frame");
    sizes.add(icon[entry] || 256);
  }
  for (const size of [16, 32, 256]) assert.ok(sizes.has(size), "missing icon size " + size);
});

test("NSIS asks once, keeps the two shortcut choices separately and skips unattended updates", () => {
  inOrder(hooks, "MUI_PAGE_CUSTOMFUNCTION_SHOW ChatFormWelcome", "MUI_PAGE_CUSTOMFUNCTION_LEAVE ChatFormLeave",
    "Function ChatFormWelcome", '"/UPDATE"', "Return", '"/NS"', "Return", '"UninstallString"',
    '$0 != ""', '$SMPROGRAMS\\ChatForm.lnk', 'ReadRegDWORD $ChatFormStart', '$DESKTOP\\ChatForm.lnk',
    'ReadRegDWORD $ChatFormDesktop', "Return", "${NSD_CreateCheckBox}", "ChatForm", "${NSD_SetState} $ChatFormCheck $ChatFormStart",
    "Function ChatFormLeave",
    "${NSD_GetState} $ChatFormCheck $ChatFormStart", "StrCpy $ChatFormDesktop $ChatFormStart");
  assert.doesNotMatch(hooks, /StrCpy \$ChatForm(Start|Desktop) (1|\$\{BST_CHECKED\})|\$\{NSD_Check\}/);
  inOrder(hooks, "!macro NSIS_HOOK_POSTINSTALL", "${IfNot} ${Silent}", "$PassiveMode <> 1",
    "$UpdateMode <> 1", "$NoShortcutMode <> 1", 'BUNDLEID "' + appId + '"',
    'ChatFormCreate "$SMPROGRAMS\\ChatForm.lnk" $ChatFormStart ChatFormStart',
    'ChatFormCreate "$DESKTOP\\ChatForm.lnk" $ChatFormDesktop ChatFormDesktop', 'BUNDLEID "${FOUNDATION_BUNDLE_ID}"');
});

test("NSIS never overwrites a link and uninstalls only links it created with the original target and arguments", () => {
  inOrder(hooks, "!macro ChatFormCreate", "${state} = ${BST_CHECKED}", '${AndIfNot} ${FileExists} "${link}"',
    'CreateShortcut "${link}" "$INSTDIR\\${MAINBINARYNAME}.exe" "--chatform" "$INSTDIR\\chatform.ico"',
    "${IfNot} ${Errors}", "SetLnkAppUserModelId", 'WriteRegDWORD SHCTX "${UNINSTKEY}" "${flag}" 1');
  inOrder(hooks, "!macro ChatFormRemove", "${state} = 1", "IShellLink::GetPath", "IShellLink::GetArguments",
    '== "$INSTDIR\\${MAINBINARYNAME}.exe"', 'S== "--chatform"', 'Delete "${link}"');
  inOrder(hooks, "!macro NSIS_HOOK_PREUNINSTALL", "ReadRegDWORD $ChatFormStart", "ReadRegDWORD $ChatFormDesktop",
    "!macro NSIS_HOOK_POSTUNINSTALL", "$UpdateMode <> 1", 'ChatFormRemove "$SMPROGRAMS\\ChatForm.lnk" $ChatFormStart',
    'ChatFormRemove "$DESKTOP\\ChatForm.lnk" $ChatFormDesktop');
  assert.equal(hooks.match(/^\s*Delete /gm)?.length, 1);
});

test("NSIS ends Foundation and the Node it carries before it replaces either, on the way in and out", () => {
  inOrder(hooks, "!macro FoundationEnd", 'CheckIfAppIsRunning "$INSTDIR\\${MAINBINARYNAME}.exe"',
    'CheckIfAppIsRunning "$INSTDIR\\server\\node.exe"', "!macroend", "!macro NSIS_HOOK_PREINSTALL", "FoundationEnd", "!macroend",
    "!macro NSIS_HOOK_PREUNINSTALL", "FoundationEnd", "ReadRegDWORD $ChatFormStart");
});

test("MSI offers an initially unselected feature only on a fresh install, including when going Back", () => {
  assert.match(fragment, /<Feature Id="ChatFormShortcuts"[^>]*Level="2"/);
  assert.doesNotMatch(fragment, /<Property Id="ChatFormChoice"/);
  const routes = [...fragment.matchAll(/<Publish Dialog="(\w+)" Control="(\w+)"[^>]+Value="ChatFormDlg"[^>]*>(.*?)<\/Publish>/gs)];
  assert.deepEqual(routes.map(([, dialog, button]) => [dialog, button]), [["InstallDirDlg", "Next"], ["VerifyReadyDlg", "Back"]]);
  for (const route of routes) assert.match(route[3], /NOT \(Installed OR WIX_UPGRADE_DETECTED OR WIX_DOWNGRADE_DETECTED OR Preselected OR PATCH\)/);
  inOrder(fragment, 'Dialog Id="ChatFormDlg"', 'Type="CheckBox"', 'Property="ChatFormChoice"', 'CheckBoxValue="1"',
    'Event="AddLocal" Value="ChatFormShortcuts">ChatFormChoice', 'Event="Remove" Value="ChatFormShortcuts">NOT ChatFormChoice',
    'Event="NewDialog" Value="VerifyReadyDlg"');
});

test("MSI gives both shortcuts the ChatForm taskbar identity and launches only Foundation --chatform", () => {
  const feature = fragment.match(/<Feature Id="ChatFormShortcuts"[^>]*>(.*?)<\/Feature>/s)?.[1];
  assert.ok(feature?.includes('<ComponentRef Id="Path"'));
  assert.match(fragment, /<Icon Id="ChatForm\.ico"[^>]*icons\\chatform\.ico"/);
  for (const [folder, component] of [["ApplicationProgramsFolder", "ChatFormStartMenu"], ["DesktopFolder", "ChatFormDesktop"]]) {
    assert.ok(feature?.includes('<ComponentRef Id="' + component + '"'));
    const directory = fragment.split('<DirectoryRef Id="' + folder + '">')[1].split("</DirectoryRef>")[0];
    inOrder(directory, '<Component Id="' + component + '"', 'Name="ChatForm"', 'Target="[#Path]"', 'Arguments="--chatform"',
      'Icon="ChatForm.ico"', 'Key="System.AppUserModel.ID" Value="' + appId + '"', '<RegistryValue Root="HKCU"', 'KeyPath="yes"');
  }
});
