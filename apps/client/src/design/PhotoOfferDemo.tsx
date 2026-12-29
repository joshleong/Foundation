/** Choosing your picture on `#/design`: the first sign-in's card, and the one your profile opens. Nothing is sent. */

import { PhotoCard } from "../login/PhotoOffer";

const nothing = async () => {};
export function PhotoOfferDemo() {
  return (
    <div className="tldemo-bars" data-photo-offer-demo>
      <PhotoCard user={{ name: "Ada Lovelace", color: "var(--viz-1)" }} first onUse={nothing} onClose={() => {}} />
      <PhotoCard user={{ name: "Kai Moreno", color: "var(--viz-3)" }} onUse={nothing} onClose={() => {}} />
    </div>
  );
}
