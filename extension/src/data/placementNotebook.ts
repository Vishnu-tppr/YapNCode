// Grounded directly from Vishnu's "Placement Java" NotebookLM sources:
// - Java_vs_Python_Syntax_Cheatsheet.pdf
// - terv_pro_training_plan_and_outcomes.md (12-Day Tech + 12-Day Non-Tech)
// - Delivery Plan - General Aptitude.pdf (SYASAN 12-Day Aptitude Plan)

export interface PyJavaRow {
  section: string;
  topic: string;
  python: string;
  java: string;
  whenToUse: string;
}

export const PY_TO_JAVA_CHEATSHEET: PyJavaRow[] = [
  // Basics & I/O
  { section: 'Basics & I/O', topic: 'Scanner input', python: 'n = int(input())', java: 'Scanner sc = new Scanner(System.in);\nint n = sc.nextInt();', whenToUse: 'Standard SkillRack & placement stdin reading.' },
  { section: 'Basics & I/O', topic: 'String <-> Int', python: 'int("5"), str(5)', java: 'Integer.parseInt("5"), String.valueOf(5)', whenToUse: 'Parsing tokens or printing numbers.' },
  { section: 'Basics & I/O', topic: 'String equality', python: 'a == b', java: 'a.equals(b)', whenToUse: 'ALWAYS use .equals() for String/Objects (== compares references!).' },
  { section: 'Basics & I/O', topic: 'Negative mod', python: '-7 % 3  # 2', java: 'Math.floorMod(-7, 3)  // 2', whenToUse: 'Java -7 % 3 gives -1; use floorMod for cyclic indexing.' },
  { section: 'Basics & I/O', topic: 'Max / Min int', python: 'float("inf")', java: 'Integer.MAX_VALUE, Integer.MIN_VALUE', whenToUse: 'Sentinel values for min/max & DP initialization.' },
  { section: 'Basics & I/O', topic: 'Char <-> ASCII', python: 'ord(c), chr(n)', java: '(int) c, (char) n, c - \'a\', c - \'0\'', whenToUse: 'Frequency arrays int[26] and digit extraction.' },

  // Strings
  { section: 'Strings', topic: 'Length & charAt', python: 'len(s), s[i]', java: 's.length(), s.charAt(i)', whenToUse: 'Strings are immutable; s[i] is invalid in Java.' },
  { section: 'Strings', topic: 'Substring', python: 's[a:b]', java: 's.substring(a, b)', whenToUse: 'End index b is exclusive, just like Python.' },
  { section: 'Strings', topic: 'Reverse string', python: 's[::-1]', java: 'new StringBuilder(s).reverse().toString()', whenToUse: 'O(N) reversal without string-concatenation O(N²) trap.' },
  { section: 'Strings', topic: 'Split whitespace', python: 's.split()', java: 's.trim().split("\\\\s+")', whenToUse: 'Handles multiple spaces cleanly in word problems.' },
  { section: 'Strings', topic: 'Sort string chars', python: '"".join(sorted(s))', java: 'char[] c = s.toCharArray(); Arrays.sort(c); new String(c);', whenToUse: 'Anagram canonical key.' },
  { section: 'Strings', topic: 'StringBuilder', python: '"".join(parts)', java: 'StringBuilder sb = new StringBuilder(); sb.append(x);', whenToUse: 'Always use StringBuilder inside loops instead of +.' },

  // Arrays & Lists
  { section: 'Arrays & Lists', topic: 'Fixed array', python: 'a = [0] * n', java: 'int[] a = new int[n]; // a.length', whenToUse: 'Fastest O(1) indexed storage; length has no ().' },
  { section: 'Arrays & Lists', topic: 'Sort + Custom sort', python: 'a.sort(key=lambda x: x[1])', java: 'Arrays.sort(a, (x, y) -> Integer.compare(x[1], y[1]));', whenToUse: 'Use Integer.compare to avoid subtraction overflow.' },
  { section: 'Arrays & Lists', topic: 'Dynamic list', python: 'a = []; a.append(x)', java: 'List<Integer> a = new ArrayList<>(); a.add(x);', whenToUse: 'Resizable array; use a.size(), a.get(i), a.set(i, v).' },
  { section: 'Arrays & Lists', topic: 'Print array', python: 'print(a)', java: 'System.out.println(Arrays.toString(a));', whenToUse: 'Plain println(a) prints memory hash, not elements.' },

  // Collections & DSA
  { section: 'Collections', topic: 'Frequency map (Counter)', python: 'Counter(a)', java: 'Map<Integer, Integer> m = new HashMap<>();\nm.put(x, m.getOrDefault(x, 0) + 1);', whenToUse: 'Hashing problems (#29–#34, Two Sum, anagrams).' },
  { section: 'Collections', topic: 'defaultdict(list)', python: 'd[k].append(v)', java: 'd.computeIfAbsent(k, z -> new ArrayList<>()).add(v);', whenToUse: 'Adjacency lists, grouping anagrams.' },
  { section: 'Collections', topic: 'HashSet', python: 's = set(); x in s', java: 'Set<Integer> s = new HashSet<>(); s.add(x); s.contains(x);', whenToUse: 'O(1) duplicate / visited checks.' },
  { section: 'Collections', topic: 'Stack (ArrayDeque)', python: 'st = []; st.append(x); st.pop()', java: 'Deque<Integer> st = new ArrayDeque<>(); st.push(x); st.pop();', whenToUse: 'Faster than legacy java.util.Stack (Valid Parentheses, NGE).' },
  { section: 'Collections', topic: 'Queue (BFS)', python: 'q = deque(); q.popleft()', java: 'Queue<Integer> q = new LinkedList<>(); q.offer(x); q.poll();', whenToUse: 'Level-order tree traversal & shortest-path BFS.' },
  { section: 'Collections', topic: 'Min / Max Heap', python: 'heapq.heappush(h, x)', java: 'PriorityQueue<Integer> minH = new PriorityQueue<>();\nPriorityQueue<Integer> maxH = new PriorityQueue<>(Collections.reverseOrder());', whenToUse: 'Top-K elements, Dijkstra, scheduling.' },

  // OOP & Linked List
  { section: 'OOP & Nodes', topic: 'Linked List Node', python: 'class Node: ...', java: 'static class Node { int val; Node next; Node(int v){ val = v; } }', whenToUse: 'Static nested class inside Main for #66–#68.' },
  { section: 'OOP & Nodes', topic: 'Tuple / Pair', python: '(dist, node)', java: 'new int[]{dist, node} // or record Pair(int a, int b){}', whenToUse: 'Lightweight pair for PriorityQueue & BFS.' }
];

export interface PlanModule {
  id: string;
  track: 'TERV Tech (12d)' | 'TERV Non-Tech (12d)' | 'SYASAN Aptitude (12d)';
  day: string;
  title: string;
  topics: string;
  weakFocus?: boolean;
}

export const PLACEMENT_PLAN_MODULES: PlanModule[] = [
  // TERV PRO 12-Day Java DSA
  { id: 'terv-t1', track: 'TERV Tech (12d)', day: 'Day 1', title: 'Java Fundamentals', topics: 'Variables, Data Types, Operators, Scanner I/O, Conditionals' },
  { id: 'terv-t2', track: 'TERV Tech (12d)', day: 'Day 2', title: 'Loops & Patterns', topics: 'for/while/do-while, Nested Loops, Star Patterns, Digit Problems' },
  { id: 'terv-t3', track: 'TERV Tech (12d)', day: 'Day 3', title: 'Arrays & Strings', topics: '1D/2D Arrays, In-place Updates, String & StringBuilder' },
  { id: 'terv-t4', track: 'TERV Tech (12d)', day: 'Day 4', title: 'Methods & Recursion', topics: 'Overloading, Recursion Basics, Modular Decomposition' },
  { id: 'terv-t5', track: 'TERV Tech (12d)', day: 'Day 5', title: 'OOPs Core', topics: 'Classes, Constructors, this, Encapsulation, Inheritance, Overriding' },
  { id: 'terv-t6', track: 'TERV Tech (12d)', day: 'Day 6', title: 'OOPs Advanced', topics: 'Polymorphism, Abstraction, Interfaces, static, final, Packages' },
  { id: 'terv-t7', track: 'TERV Tech (12d)', day: 'Day 7', title: 'Exceptions & Threads', topics: 'try-catch-finally, Custom Exceptions, Thread Lifecycle, Synchronization' },
  { id: 'terv-t8', track: 'TERV Tech (12d)', day: 'Day 8', title: 'DSA Foundations & Search', topics: 'Complexity, Binary Search, Two Pointers, Prefix Sums' },
  { id: 'terv-t9', track: 'TERV Tech (12d)', day: 'Day 9', title: 'Recursion, Hashing & Sorting', topics: 'Backtracking, HashMap/HashSet, Merge/Quick Sort, Bit Manipulation' },
  { id: 'terv-t10', track: 'TERV Tech (12d)', day: 'Day 10', title: 'Linear Data Structures', topics: 'Stack, Queue, Deque, Singly/Doubly/Circular Linked Lists' },
  { id: 'terv-t11', track: 'TERV Tech (12d)', day: 'Day 11', title: 'Trees, Tries & Heaps', topics: 'Binary Trees, BST, Tries, PriorityQueue Top-K' },
  { id: 'terv-t12', track: 'TERV Tech (12d)', day: 'Day 12', title: 'Greedy, DP & Graphs', topics: 'Greedy, 1D/2D DP, Grid/Graph BFS & DFS, Cycle Detection' },

  // SYASAN 12-Day Aptitude (weak Quant areas flagged with weakFocus: true)
  { id: 'sya-1', track: 'SYASAN Aptitude (12d)', day: 'Day 1', title: 'Number Properties, LCM/HCF, Surds & Roots', topics: 'Divisibility, Remainders, Unit Digits, Surds & Indices, Square/Cube Roots' },
  { id: 'sya-2', track: 'SYASAN Aptitude (12d)', day: 'Day 2', title: 'Equations, Ratio, Percentages, Profit & Loss', topics: 'Ages, Ratio/Proportion, Percentages, Profit & Loss (CP/SP/MP)', weakFocus: true },
  { id: 'sya-3', track: 'SYASAN Aptitude (12d)', day: 'Day 3', title: 'Averages, Mixtures, Partnership, SI & CI', topics: 'Weighted Averages, Alligation Cross, Partnerships, Interest' },
  { id: 'sya-4', track: 'SYASAN Aptitude (12d)', day: 'Day 4', title: 'Speed-Distance-Time, Boats, Work & Pipes', topics: 'Relative Speed, Trains, Boats & Streams, Time & Work, Pipes', weakFocus: true },
  { id: 'sya-5', track: 'SYASAN Aptitude (12d)', day: 'Day 5', title: 'Progressions, P&C, Probability', topics: 'AP/GP, Permutations & Combinations, Probability (and/or, replacement)', weakFocus: true },
  { id: 'sya-6', track: 'SYASAN Aptitude (12d)', day: 'Day 6', title: 'Area, Volume & Series', topics: 'Mensuration, Odd Man Out, Number/Letter/Pattern Series' },
  { id: 'sya-7', track: 'SYASAN Aptitude (12d)', day: 'Day 7', title: 'Missing Values & Coding-Decoding', topics: 'Alphanumeric Test, Letter/Number/Symbol Coding-Decoding' },
  { id: 'sya-8', track: 'SYASAN Aptitude (12d)', day: 'Day 8', title: 'Binary Logic, Syllogisms & Inequality', topics: 'Cryptarithmetic, Venn Syllogisms, Coded Inequalities' },
  { id: 'sya-9', track: 'SYASAN Aptitude (12d)', day: 'Day 9', title: 'DI, Analytical, Blood Relations & Directions', topics: 'Data Sufficiency, Seating/Puzzles, Family Tree, Direction Sense' },
  { id: 'sya-10', track: 'SYASAN Aptitude (12d)', day: 'Day 10', title: 'Clocks, Calendars, Dices & Cubes', topics: 'Hand Angles, Odd Days, Dice Opposite Faces, Painted Cubes' },
  { id: 'sya-11', track: 'SYASAN Aptitude (12d)', day: 'Day 11', title: 'Grammar, Error Spotting & Completion', topics: 'Tenses, Articles, Prepositions, SVA, Parallelism, Modifiers' },
  { id: 'sya-12', track: 'SYASAN Aptitude (12d)', day: 'Day 12', title: 'Analogies, Para Jumbles & RC', topics: 'Mandatory Pairs, Odd Sentence Out, Reading Comprehension' },

  // TERV Non-Tech Highlights
  { id: 'terv-n1', track: 'TERV Non-Tech (12d)', day: 'Days 1–4', title: 'Quants Sprint + 20Q/30m Mini Tests', topics: 'Numbers -> Percentages/P&L -> Work/Speed -> Probability/DI', weakFocus: true },
  { id: 'terv-n2', track: 'TERV Non-Tech (12d)', day: 'Days 5–6', title: 'Logical Reasoning & Seating Puzzles', topics: 'Series, Syllogisms, Linear & Circular Arrangements (8 min/puzzle)' },
  { id: 'terv-n3', track: 'TERV Non-Tech (12d)', day: 'Days 7–10', title: 'Verbal 7 Rules, Vocab, RC & Para Jumbles', topics: 'SVA, Tenses, Context Clues, Main Idea/Inference, Critical Reasoning' },
  { id: 'terv-n4', track: 'TERV Non-Tech (12d)', day: 'Days 11–12', title: 'GD, HR, Self-Intro & Resume Mock PI', topics: '60s Pitch, STAR HR Answers, ATS Resume, Mock GD & PI' }
];
