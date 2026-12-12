/**
 * A Mealy machine written as a table instead of a `switch`: for each state, what each event does.
 *
 *   δ(q, σ) = table[q][σ](q, σ)  →  the next state and the effects to carry out
 *
 * A pair the table leaves out is a self-loop with no effects, so δ is total without listing every pair,
 * and a state with an empty row can never be left.
 */
export interface Step<S, O> {
  state: S;
  effects: readonly O[];
}

type Event = { type: string };

/** The states of `S` whose `D` field is `Q`. */
type In<S, D extends keyof S, Q> = Extract<S, Record<D, Q>>;

/** What each event does in the state `Q`, moving to any state of `S`. */
export type Row<Q, S, E extends Event, C, O> = {
  [T in E["type"]]?: (state: Q, event: Extract<E, { type: T }>, context: C) => Step<S, O>;
};

/** One row for each value of the field `D` that tells the states of `S` apart. */
export type Table<S extends Record<D, string>, D extends keyof S, E extends Event, C, O> = {
  [Q in S[D]]: Row<In<S, D, Q>, S, E, C, O>;
};

/** Moves to `state`, asking for `effects`. */
export const to = <S, O = never>(state: S, ...effects: O[]): Step<S, O> => ({ state, effects });

/**
 * The transition function of `table`, whose states are told apart by their `key` field.
 * Pure: the caller keeps the state and carries out the effects.
 */
export function machine<S extends Record<D, string>, D extends keyof S, E extends Event, C = void, O = never>(
  key: D, table: Table<S, D, E, C, O>,
) {
  return (state: S, event: E, context: C): Step<S, O> => {
    const row = table[state[key]] as Row<S, S, E, C, O>;
    const act = row[event.type as E["type"]] as ((state: S, event: E, context: C) => Step<S, O>) | undefined;
    return act ? act(state, event, context) : to(state);
  };
}
