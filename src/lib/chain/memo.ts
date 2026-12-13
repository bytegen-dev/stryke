import { getAddMemoInstruction, MEMO_PROGRAM_ADDRESS } from "@solana-program/memo";
import type { Instruction } from "@solana/kit";

export const MEMO_PROGRAM: string = MEMO_PROGRAM_ADDRESS;

/**
 * A line saying what a demo trade is, sent in the same transaction, so a person, an explorer or an AI agent can read it without the program's interface file. It is what
 * was asked for, not proof of the result: the program's own instruction and events are that. It goes last, so it never comes between a signed price and its trade.
 */
export const tradeMemo = (trade: Record<string, string | number>): Instruction => getAddMemoInstruction({ memo: JSON.stringify({ app: "stryke", v: 1, ...trade }) });
