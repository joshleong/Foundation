/**
 * The code an app shows while it waits for its sign-in in the system browser. After Google, the browser
 * lands on Foundation's own page, which says an app on a computer is asking to sign in as this person,
 * shows the same code, and asks for a press ("This is me, sign that app in" / "Not me"). The app gets its
 * session only after that press, so the person checks the two codes match first. Beside the code is the
 * figure its letters draw (packages/protocol signInFigure), as on the browser's page. The words name only the
 * code: an app or a server from before the figure shows none.
 */
import { FLOWFORM } from "../backend/line";
import { figurePath, signInFigure } from "@foundation/protocol";

export function SignInCode({ code }: { code: string }) {
  const stars = signInFigure(code);
  return (
    <div className="signin-code">
      {/* Beta's own server draws no figure to match */}
      {!FLOWFORM && (
        <svg className="signin-code-figure" viewBox="-70 -70 140 140" aria-hidden>
          <circle r="66" pathLength={60} />
          <path key={code} pathLength={1} d={figurePath(stars)} />
          {stars.map((s, i) => (
            <circle key={i} className="is-star" cx={s.x} cy={s.y} r={4} />
          ))}
        </svg>
      )}
      <div className={`f-eyebrow${FLOWFORM ? "" : " login-eyebrow"}`} data-shape="text">
        This app's code
      </div>
      <div className="signin-code-value" data-shape="text" aria-label={`Code ${code.split("").join(" ")}`}>
        {code}
      </div>
      <p className="signin-code-note" data-shape="text">
        Your browser shows a code after Google. Press “This is me” there only if it matches this one.
      </p>
    </div>
  );
}
