/**
 * The vault on the phone (docs/vault.md): the page packages/vault draws for the desktop's clipboard, over
 * this phone's own copy. It shares nothing by itself: the sealed file goes to and from the computer by hand
 * (Drives and copies), through Files, AirDrop or Send. In a browser (the simulator) the vault is pretend.
 */
import { useEffect, useState } from "react";
import { VaultRoom, shellDoor, type VaultDoor } from "@foundation/vault";
import { invoke, isTauri } from "@tauri-apps/api/core";
import "@foundation/vault/vault.css";
import { CARDS, pretendVault } from "@foundation/vault/pretend";

/** the page may listen to no event (capabilities/default.json), so it asks whether the vault has locked itself */
function real(): VaultDoor {
  const door = shellDoor(invoke, () => () => {});
  return {
    ...door,
    on: (fn) => {
      let was = "";
      const ask = () =>
        void door.state().then(
          (s) => {
            if (was === "open" && s.is !== "open") fn("locked");
            was = s.is;
          },
          () => {},
        );
      const t = window.setInterval(ask, 2000);
      // back from another app: at once, before anyone sees a card
      document.addEventListener("visibilitychange", ask);
      return () => {
        window.clearInterval(t);
        document.removeEventListener("visibilitychange", ask);
      };
    },
  };
}
/** the simulator's opens with the bars 7 8 9 4 5 6 */
const door = isTauri() ? real() : pretendVault({ is: "locked", tune: [6, 7, 8, 3, 4, 5], cards: CARDS, device: "phone" });

export function Vault() {
  // drawn over while the app is put away, so no card is in the picture the phone may keep of it
  const [away, setAway] = useState(false);
  useEffect(() => {
    const see = () => setAway(document.hidden);
    document.addEventListener("visibilitychange", see);
    return () => document.removeEventListener("visibilitychange", see);
  }, []);
  return (
    <div className="vault-stage f-room" data-away={away || undefined}>
      <VaultRoom door={door} device="phone" />
    </div>
  );
}
