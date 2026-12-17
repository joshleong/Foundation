import { Fragment, useLayoutEffect, useRef, type Ref } from "react";
import { createPortal } from "react-dom";
import { onCamera } from "../state/camera";
import { placeTip } from "../shell/Tip";
import { CardButton } from "../components/CardChrome";
import { NeuronGlyph } from "../neuron/NeuronGlyph";

type Connection =
  | { state: "save"; inputs: string[] }
  | { state: "trust"; origin: string }
  | { state: "saving" }
  | { state: "saved"; wires: number };

type Props = Connection & { onPress?: () => void; onCancel?: () => void };

const access = "Apps here can receive wired data, keep sign-ins and storage, and request camera, microphone and clipboard access. Esc cancels.";

export function AppTrustTip({ origin, tipRef }: { origin: string; tipRef?: Ref<HTMLDivElement> }) {
  return (
    <div ref={tipRef} className="f-tip is-on app-access-tip" data-app-trust role="status">
      <strong>{origin.split(".").map((part, i) => i === 0 ? part : <Fragment key={i}>.<wbr />{part}</Fragment>)}</strong>
      {access}
    </div>
  );
}

export function AppConnection(props: Props) {
  const anchor = useRef<HTMLSpanElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = notice.current;
    const button = anchor.current?.parentElement;
    if (!el || !button) return;
    const place = () => placeTip(el, button);
    place();
    const off = onCamera(place);
    window.addEventListener("resize", place);
    return () => {
      off();
      window.removeEventListener("resize", place);
    };
  }, [props.state]);

  if (props.state === "saved") {
    if (!props.wires) return null;
    const count = props.wires === 1 ? "1 wire" : `${props.wires} wires`;
    return (
      <CardButton className="panel-chip app-connection" label={`${count} · Open Neuron view`} data-app-wires onClick={props.onPress}>
        <NeuronGlyph size={14} />
        {count}
      </CardButton>
    );
  }

  if (props.state === "saving") {
    return <CardButton className="panel-chip app-connection is-save" label="Saving app" data-save-app="saving" disabled>Saving…</CardButton>;
  }
  const waiting = props.state === "save" && props.inputs.length > 0;
  const label = props.state === "trust" ? "Trust app?" : waiting ? "Save to receive" : "Save";
  const tip = props.state === "trust"
    ? `${label} ${props.origin}. ${access}`
    : waiting
      ? `Save to receive Grid data on ${props.inputs.join(", ")}. Review the host before sharing.`
      : "Save this app to receive Grid data and make it available in search";
  return (
    <CardButton
      className={`panel-chip app-connection is-save${waiting ? " is-waiting" : ""}`}
      label={tip}
      tip={props.state === "trust" ? "" : tip}
      data-save-app={props.state}
      onClick={props.onPress}
      onBlur={props.onCancel}
      onKeyDown={(e) => {
        if (e.key === "Escape" && props.state === "trust") {
          e.stopPropagation();
          props.onCancel?.();
        }
      }}
    >
      <span ref={anchor}>{label}</span>
      {props.state === "trust" && props.onPress && createPortal(<AppTrustTip origin={props.origin} tipRef={notice} />, document.body)}
    </CardButton>
  );
}
