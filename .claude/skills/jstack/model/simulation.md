# Physical studies and simulation

## Put the decision in the model

1. Name the requested duty, operating conditions, constraints and quantity that decides the
   choice. Trace the path from source through each interface to the load and back. At each
   handoff check units, sign, reference frame and which losses are already counted. A drawing can
   show that a motor fits while the motor misses the required torque at operating speed.
2. Start from the project's actual assembly and operating point. Read the dimensions and limits
   from their owners. Keep the grades and sources of material properties, loads and assumptions
   (`principles/grade-every-number.md`). Expose an assumed input that could reverse the choice.
3. Predict a bound or trend before tuning. Choose the cheapest model that resolves the decision.
   When comparing designs, hold the load fixed. Vary the limiting input through its plausible
   range. Show achieved output, shortfall, binding constraint and tradeoff.
   If the choice flips, name the measurement that would settle it.

## Check the calculation

Use the production calculation. Keep the case reproducible from its input snapshot, model and
solver versions, boundary and initial conditions, and applicable mesh, time step, seed and stop
criteria. Check what actually ran, including any clamped input or substituted property.

| Question | Evidence |
|---|---|
| Does it balance? | Close the relevant mass, force, moment or energy balance against the imposed load. Count storage changes and losses. Check individual branches as well as totals. |
| Does it solve the intended problem? | Use a simple case with an independent answer under matching conditions (`principles/work-the-claim-a-second-way.md`). Record error in units, tolerance and why. Include zero or a limiting case where meaningful. |
| Is the result resolved? | Check finite values and convergence. For a discretised model, refine the grid or time step at fixed physical conditions and compare the decision quantity. A steady force can still be wrong on a coarse mesh. |
| What has been validated? | Distinguish replay of a prior run, agreement with an analytic case and agreement with a matched physical measurement. Keep known discrepancies visible even when regression checks pass. A regression tolerance gives no physical uncertainty band. |

## Carry the result through

Where a study feeds another tool, pass the achieved operating point with units, input identity
and limits. Drive the consumer from it. For example, cap the only supply below demand and check
that unmet load appears and the readout and flow drawing agree at the same time step.

Exercise a good run and an invalid one. If a solve fails, hits its iteration limit without
converging or has missing inputs, keep the diagnostics and withhold that prediction from ratings,
exports and downstream calculations. Label illustrative fields and screening estimates. Keep an
out-of-band result from replacing a trusted rating. For a worker, change the design mid-run or
cancel it. A late result belongs to its original input.
Reopen a saved study and verify the match before reusing it.

Report what the comparison lets the person decide and which uncertainty still matters. Link the
case, settings, results and checks. Say which physical tests or engineering reviews remain open.
