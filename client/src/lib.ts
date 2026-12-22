import { api, type ApiResponse } from "./api";

export type ListData = ApiResponse<typeof api, "listSets">;
export type SetSummary = ListData["sets"][number];
export type SetData = ApiResponse<typeof api, "getSet">;
export type Flashcard = SetData["cards"][number];
export type QuizQuestion = SetData["questions"][number];
export type Difficulty = "easy" | "medium" | "hard" | "mixed";

export const MAX_SOURCE_CHARS = 40000;
export const MIN_SOURCE_CHARS = 80;

export function fmtDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = copy[i];
    const b = copy[j];
    if (a !== undefined && b !== undefined) {
      copy[i] = b;
      copy[j] = a;
    }
  }
  return copy;
}

export const SAMPLE_NOTES = `Data Structures — Core Notes

An array stores elements in contiguous memory, so accessing an element by index is O(1). Inserting or deleting in the middle of an array is O(n) because elements must shift. A linked list stores nodes connected by pointers; inserting at a known position is O(1), but searching is O(n) because you must traverse from the head.

A stack is a LIFO structure (last in, first out) supporting push and pop, both O(1). Stacks are used for function call management, undo features, and expression evaluation. A queue is FIFO (first in, first out) supporting enqueue and dequeue, both O(1) with a proper implementation. Queues are used in breadth-first search and task scheduling.

A hash table maps keys to values using a hash function. Average lookup, insertion, and deletion are O(1), but worst case is O(n) when many collisions occur. Collisions are handled by chaining (a list per bucket) or open addressing (probing for the next free slot). The load factor is the number of entries divided by the number of buckets; tables resize when it gets too high.

A binary search tree keeps smaller values in the left subtree and larger values in the right subtree. Search, insert, and delete are O(log n) on a balanced tree but degrade to O(n) if the tree becomes a straight line. In-order traversal of a BST visits values in sorted order. AVL and Red-Black trees self-balance to guarantee O(log n) operations.

Big-O notation describes how runtime grows with input size. O(1) is constant, O(log n) is logarithmic, O(n) is linear, O(n log n) is typical of efficient sorting algorithms like merge sort, and O(n squared) is typical of simple sorts like bubble sort. Binary search on a sorted array runs in O(log n) because it halves the search space each step.`;
