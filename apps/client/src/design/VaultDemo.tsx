/**
 * `#/design` → Cards → The vault: the real page (packages/vault) over a pretend vault with made-up
 * cards. Nothing here is encrypted, sent or copied. The tune on the locked one is the bars 7 8 9 4 5 6.
 */
import { useMemo } from "react";
import { VaultRoom } from "@foundation/vault";
import { CARDS, pretendVault, type Pretend } from "@foundation/vault/pretend";
import "@foundation/vault/vault.css";

const TUNE = [6, 7, 8, 3, 4, 5];
const DRIVE = { root: "E:\\", name: "Field SSD", free: 412e9, vault: "none" as const, app: false, level: null };

function Pane({ name, width, vault, device }: { name: string; width: 260 | 400 | 560; vault: Pretend; device?: "phone" }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const door = useMemo(() => pretendVault(vault), []);
  return (
    <figure className="vault-demo-pane" data-width={width} data-vault-demo={name}>
      <div className="f-room">
        <VaultRoom door={door} device={device} />
      </div>
      <figcaption>
        {name}, {width}
      </figcaption>
    </figure>
  );
}

export function VaultDemo() {
  return (
    <div className="vault-demo">
      <Pane name="Locked" width={400} vault={{ is: "locked", tune: TUNE, cards: CARDS, passkeys: ["Passkey"], mail: "you@example.com", drives: [DRIVE] }} />
      <Pane name="Open" width={400} vault={{ is: "open", tune: TUNE, cards: CARDS, passkeys: ["Passkey"], drives: [DRIVE] }} />
      <Pane name="First time" width={400} vault={{}} />
      <Pane name="Damaged" width={400} vault={{ is: "locked", tune: TUNE, cards: CARDS, damaged: true, drives: [{ ...DRIVE, vault: "ours" }] }} />
      <Pane name="Narrow" width={260} vault={{ is: "open", tune: TUNE, cards: CARDS.slice(0, 4), drives: [DRIVE] }} />
      <Pane name="Wide" width={560} vault={{ is: "open", tune: TUNE, cards: CARDS, drives: [DRIVE] }} />
    </div>
  );
}
