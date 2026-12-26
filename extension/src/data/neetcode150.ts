export interface NeetCodeProblem {
  id: number;
  title: string;
  slug: string;
  category: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
}

type RawNC = [string, string, 'E' | 'M' | 'H'];

const RAW_GROUPS: Array<[string, RawNC[]]> = [
  ['Arrays & Hashing', [
    ['Contains Duplicate', 'contains-duplicate', 'E'],
    ['Valid Anagram', 'valid-anagram', 'E'],
    ['Two Sum', 'two-sum', 'E'],
    ['Group Anagrams', 'group-anagrams', 'M'],
    ['Top K Frequent Elements', 'top-k-frequent-elements', 'M'],
    ['Encode and Decode Strings', 'encode-and-decode-strings', 'M'],
    ['Product of Array Except Self', 'product-of-array-except-self', 'M'],
    ['Valid Sudoku', 'valid-sudoku', 'M'],
    ['Longest Consecutive Sequence', 'longest-consecutive-sequence', 'M']
  ]],
  ['Two Pointers', [
    ['Valid Palindrome', 'valid-palindrome', 'E'],
    ['Two Sum II - Input Array Is Sorted', 'two-sum-ii-input-array-is-sorted', 'M'],
    ['3Sum', '3sum', 'M'],
    ['Container With Most Water', 'container-with-most-water', 'M'],
    ['Trapping Rain Water', 'trapping-rain-water', 'H']
  ]],
  ['Sliding Window', [
    ['Best Time to Buy and Sell Stock', 'best-time-to-buy-and-sell-stock', 'E'],
    ['Longest Substring Without Repeating Characters', 'longest-substring-without-repeating-characters', 'M'],
    ['Longest Repeating Character Replacement', 'longest-repeating-character-replacement', 'M'],
    ['Permutation in String', 'permutation-in-string', 'M'],
    ['Minimum Window Substring', 'minimum-window-substring', 'H'],
    ['Sliding Window Maximum', 'sliding-window-maximum', 'H']
  ]],
  ['Stack', [
    ['Valid Parentheses', 'valid-parentheses', 'E'],
    ['Min Stack', 'min-stack', 'M'],
    ['Evaluate Reverse Polish Notation', 'evaluate-reverse-polish-notation', 'M'],
    ['Generate Parentheses', 'generate-parentheses', 'M'],
    ['Daily Temperatures', 'daily-temperatures', 'M'],
    ['Car Fleet', 'car-fleet', 'M'],
    ['Largest Rectangle in Histogram', 'largest-rectangle-in-histogram', 'H']
  ]],
  ['Binary Search', [
    ['Binary Search', 'binary-search', 'E'],
    ['Search a 2D Matrix', 'search-a-2d-matrix', 'M'],
    ['Koko Eating Bananas', 'koko-eating-bananas', 'M'],
    ['Find Minimum in Rotated Sorted Array', 'find-minimum-in-rotated-sorted-array', 'M'],
    ['Search in Rotated Sorted Array', 'search-in-rotated-sorted-array', 'M'],
    ['Time Based Key-Value Store', 'time-based-key-value-store', 'M'],
    ['Median of Two Sorted Arrays', 'median-of-two-sorted-arrays', 'H']
  ]],
  ['Linked List', [
    ['Reverse Linked List', 'reverse-linked-list', 'E'],
    ['Merge Two Sorted Lists', 'merge-two-sorted-lists', 'E'],
    ['Linked List Cycle', 'linked-list-cycle', 'E'],
    ['Reorder List', 'reorder-list', 'M'],
    ['Remove Nth Node From End of List', 'remove-nth-node-from-end-of-list', 'M'],
    ['Copy List with Random Pointer', 'copy-list-with-random-pointer', 'M'],
    ['Add Two Numbers', 'add-two-numbers', 'M'],
    ['Find the Duplicate Number', 'find-the-duplicate-number', 'M'],
    ['LRU Cache', 'lru-cache', 'M'],
    ['Merge k Sorted Lists', 'merge-k-sorted-lists', 'H'],
    ['Reverse Nodes in k-Group', 'reverse-nodes-in-k-group', 'H']
  ]],
  ['Trees', [
    ['Invert Binary Tree', 'invert-binary-tree', 'E'],
    ['Maximum Depth of Binary Tree', 'maximum-depth-of-binary-tree', 'E'],
    ['Diameter of Binary Tree', 'diameter-of-binary-tree', 'E'],
    ['Balanced Binary Tree', 'balanced-binary-tree', 'E'],
    ['Same Tree', 'same-tree', 'E'],
    ['Subtree of Another Tree', 'subtree-of-another-tree', 'E'],
    ['Lowest Common Ancestor of a BST', 'lowest-common-ancestor-of-a-binary-search-tree', 'M'],
    ['Binary Tree Level Order Traversal', 'binary-tree-level-order-traversal', 'M'],
    ['Binary Tree Right Side View', 'binary-tree-right-side-view', 'M'],
    ['Count Good Nodes in Binary Tree', 'count-good-nodes-in-binary-tree', 'M'],
    ['Validate Binary Search Tree', 'validate-binary-search-tree', 'M'],
    ['Kth Smallest Element in a BST', 'kth-smallest-element-in-a-bst', 'M'],
    ['Construct Binary Tree from Preorder and Inorder', 'construct-binary-tree-from-preorder-and-inorder-traversal', 'M'],
    ['Binary Tree Maximum Path Sum', 'binary-tree-maximum-path-sum', 'H'],
    ['Serialize and Deserialize Binary Tree', 'serialize-and-deserialize-binary-tree', 'H']
  ]],
  ['Tries', [
    ['Implement Trie (Prefix Tree)', 'implement-trie-prefix-tree', 'M'],
    ['Design Add and Search Words Data Structure', 'design-add-and-search-words-data-structure', 'M'],
    ['Word Search II', 'word-search-ii', 'H']
  ]],
  ['Heap / Priority Queue', [
    ['Kth Largest Element in a Stream', 'kth-largest-element-in-a-stream', 'E'],
    ['Last Stone Weight', 'last-stone-weight', 'E'],
    ['K Closest Points to Origin', 'k-closest-points-to-origin', 'M'],
    ['Kth Largest Element in an Array', 'kth-largest-element-in-an-array', 'M'],
    ['Task Scheduler', 'task-scheduler', 'M'],
    ['Design Twitter', 'design-twitter', 'M'],
    ['Find Median from Data Stream', 'find-median-from-data-stream', 'H']
  ]],
  ['Backtracking', [
    ['Subsets', 'subsets', 'M'],
    ['Combination Sum', 'combination-sum', 'M'],
    ['Permutations', 'permutations', 'M'],
    ['Subsets II', 'subsets-ii', 'M'],
    ['Combination Sum II', 'combination-sum-ii', 'M'],
    ['Word Search', 'word-search', 'M'],
    ['Palindrome Partitioning', 'palindrome-partitioning', 'M'],
    ['Letter Combinations of a Phone Number', 'letter-combinations-of-a-phone-number', 'M'],
    ['N-Queens', 'n-queens', 'H']
  ]],
  ['Graphs', [
    ['Number of Islands', 'number-of-islands', 'M'],
    ['Max Area of Island', 'max-area-of-island', 'M'],
    ['Clone Graph', 'clone-graph', 'M'],
    ['Walls and Gates', 'walls-and-gates', 'M'],
    ['Rotting Oranges', 'rotting-oranges', 'M'],
    ['Pacific Atlantic Water Flow', 'pacific-atlantic-water-flow', 'M'],
    ['Surrounded Regions', 'surrounded-regions', 'M'],
    ['Course Schedule', 'course-schedule', 'M'],
    ['Course Schedule II', 'course-schedule-ii', 'M'],
    ['Graph Valid Tree', 'graph-valid-tree', 'M'],
    ['Number of Connected Components', 'number-of-connected-components-in-an-undirected-graph', 'M'],
    ['Redundant Connection', 'redundant-connection', 'M'],
    ['Word Ladder', 'word-ladder', 'H']
  ]],
  ['Advanced Graphs', [
    ['Reconstruct Itinerary', 'reconstruct-itinerary', 'H'],
    ['Min Cost to Connect All Points', 'min-cost-to-connect-all-points', 'M'],
    ['Network Delay Time', 'network-delay-time', 'M'],
    ['Swim in Rising Water', 'swim-in-rising-water', 'H'],
    ['Alien Dictionary', 'alien-dictionary', 'H'],
    ['Cheapest Flights Within K Stops', 'cheapest-flights-within-k-stops', 'M']
  ]],
  ['1-D Dynamic Programming', [
    ['Climbing Stairs', 'climbing-stairs', 'E'],
    ['Min Cost Climbing Stairs', 'min-cost-climbing-stairs', 'E'],
    ['House Robber', 'house-robber', 'M'],
    ['House Robber II', 'house-robber-ii', 'M'],
    ['Longest Palindromic Substring', 'longest-palindromic-substring', 'M'],
    ['Palindromic Substrings', 'palindromic-substrings', 'M'],
    ['Decode Ways', 'decode-ways', 'M'],
    ['Coin Change', 'coin-change', 'M'],
    ['Maximum Product Subarray', 'maximum-product-subarray', 'M'],
    ['Word Break', 'word-break', 'M'],
    ['Longest Increasing Subsequence', 'longest-increasing-subsequence', 'M'],
    ['Partition Equal Subset Sum', 'partition-equal-subset-sum', 'M']
  ]],
  ['2-D Dynamic Programming', [
    ['Unique Paths', 'unique-paths', 'M'],
    ['Longest Common Subsequence', 'longest-common-subsequence', 'M'],
    ['Best Time to Buy and Sell Stock with Cooldown', 'best-time-to-buy-and-sell-stock-with-cooldown', 'M'],
    ['Coin Change II', 'coin-change-ii', 'M'],
    ['Target Sum', 'target-sum', 'M'],
    ['Interleaving String', 'interleaving-string', 'M'],
    ['Longest Increasing Path in a Matrix', 'longest-increasing-path-in-a-matrix', 'H'],
    ['Distinct Subsequences', 'distinct-subsequences', 'H'],
    ['Edit Distance', 'edit-distance', 'M'],
    ['Burst Balloons', 'burst-balloons', 'H'],
    ['Regular Expression Matching', 'regular-expression-matching', 'H']
  ]],
  ['Greedy', [
    ['Maximum Subarray', 'maximum-subarray', 'M'],
    ['Jump Game', 'jump-game', 'M'],
    ['Jump Game II', 'jump-game-ii', 'M'],
    ['Gas Station', 'gas-station', 'M'],
    ['Hand of Straights', 'hand-of-straights', 'M'],
    ['Merge Triplets to Form Target Triplet', 'merge-triplets-to-form-target-triplet', 'M'],
    ['Partition Labels', 'partition-labels', 'M'],
    ['Valid Parenthesis String', 'valid-parenthesis-string', 'M']
  ]],
  ['Intervals', [
    ['Insert Interval', 'insert-interval', 'M'],
    ['Merge Intervals', 'merge-intervals', 'M'],
    ['Non-overlapping Intervals', 'non-overlapping-intervals', 'M'],
    ['Meeting Rooms', 'meeting-rooms', 'E'],
    ['Meeting Rooms II', 'meeting-rooms-ii', 'M'],
    ['Minimum Interval to Include Each Query', 'minimum-interval-to-include-each-query', 'H']
  ]],
  ['Math & Geometry', [
    ['Rotate Image', 'rotate-image', 'M'],
    ['Spiral Matrix', 'spiral-matrix', 'M'],
    ['Set Matrix Zeroes', 'set-matrix-zeroes', 'M'],
    ['Happy Number', 'happy-number', 'E'],
    ['Plus One', 'plus-one', 'E'],
    ['Pow(x, n)', 'powx-n', 'M'],
    ['Multiply Strings', 'multiply-strings', 'M'],
    ['Detect Squares', 'detect-squares', 'M']
  ]],
  ['Bit Manipulation', [
    ['Single Number', 'single-number', 'E'],
    ['Number of 1 Bits', 'number-of-1-bits', 'E'],
    ['Counting Bits', 'counting-bits', 'E'],
    ['Reverse Bits', 'reverse-bits', 'E'],
    ['Missing Number', 'missing-number', 'E'],
    ['Sum of Two Integers', 'sum-of-two-integers', 'M'],
    ['Reverse Integer', 'reverse-integer', 'M']
  ]]
];

const DIFF_MAP: Record<'E' | 'M' | 'H', 'Easy' | 'Medium' | 'Hard'> = {
  E: 'Easy',
  M: 'Medium',
  H: 'Hard'
};

let seq = 1;
export const NEETCODE_150: NeetCodeProblem[] = RAW_GROUPS.flatMap(([category, items]) =>
  items.map(([title, slug, d]) => ({
    id: seq++,
    title,
    slug,
    category,
    difficulty: DIFF_MAP[d]
  }))
);

export const NEETCODE_CATEGORIES: string[] = RAW_GROUPS.map(([cat]) => cat);
