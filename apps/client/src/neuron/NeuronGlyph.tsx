import "./neuron-glyph.css";

/**
 * The neuron view's mark: a body in the middle with a ring round it, two lanes curving in on the left and two curving
 * out on the right. One drawing for a section's header, menus, ⌘K and a picture's pill, in the colour of whatever
 * wears it. On a button under the pointer, something runs down the lanes and the body breathes (neuron-glyph.css).
 */
export function NeuronGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg className="neuron-mark" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden>
      <circle className="neuron-ring" cx="8" cy="8" r="4.1" strokeWidth="1" opacity="0.4" />
      <circle className="neuron-body" cx="8" cy="8" r="2.1" fill="currentColor" stroke="none" />
      <path className="neuron-in" d="M1 3.5C3 3.5 3.4 6.4 4.4 7.2M1 12.5C3 12.5 3.4 9.6 4.4 8.8" opacity="0.6" />
      <path className="neuron-out" d="M15 3.5C13 3.5 12.6 6.4 11.6 7.2M15 12.5C13 12.5 12.6 9.6 11.6 8.8" />
    </svg>
  );
}
