export interface Dsa68Problem {
  id: number;
  title: string;
  category: string;
  patternCue: string;
  recommendedOrder?: number;
}

export const DSA_68_PROBLEMS: Dsa68Problem[] = [
  // Math (1-14)
  { id: 1, title: 'Count digits', category: 'Math', patternCue: 'When you see digit extraction, ask first: n % 10 (last digit) and n /= 10 (shrink).' },
  { id: 2, title: 'Count odd digits', category: 'Math', patternCue: 'When you see digit property checks, ask first: extract d = n % 10, test (d & 1) == 1.' },
  { id: 3, title: 'Reverse a number', category: 'Math', patternCue: 'When you see number reversal, ask first: rev = rev * 10 + (n % 10), watch int overflow.' },
  { id: 4, title: 'Palindrome number', category: 'Math', patternCue: 'When you see palindrome number, ask first: save original n before mutating it in the loop.' },
  { id: 5, title: 'Largest digit', category: 'Math', patternCue: 'When you see max/min digit, ask first: track best = 0 and update Math.max(best, n % 10).' },
  { id: 6, title: 'Factorial', category: 'Math', patternCue: 'When you see factorial, ask first: will result overflow int? Use long (up to 20!).' },
  { id: 7, title: 'GCD', category: 'Math', patternCue: 'When you see GCD/HCF, ask first: Euclidean loop while (b != 0) { int t = a % b; a = b; b = t; }.' },
  { id: 8, title: 'LCM', category: 'Math', patternCue: 'When you see LCM, ask first: (a / gcd(a, b)) * b — divide before multiplying to prevent overflow.' },
  { id: 9, title: 'Prime check', category: 'Math', patternCue: 'When you see primality, ask first: loop i * i <= n (never Math.sqrt in loop) and handle n < 2.' },
  { id: 10, title: 'Primes up to N', category: 'Math', patternCue: 'When you see all primes up to N, ask first: Sieve of Eratosthenes boolean[] isComposite.' },
  { id: 11, title: 'Fibonacci without recursion', category: 'Math', patternCue: 'When you see iterative Fibonacci, ask first: keep two rolling variables a, b in O(1) space.' },
  { id: 12, title: 'Armstrong number', category: 'Math', patternCue: 'When you see Armstrong/narcissistic number, ask first: count digits k first, then sum pow(d, k).' },
  { id: 13, title: 'Digit sum', category: 'Math', patternCue: 'When you see digit sum / digital root, ask first: sum += n % 10; n /= 10.' },
  { id: 14, title: 'Binary <-> decimal', category: 'Math', patternCue: 'When you see base conversion, ask first: % 2 & / 2 for dec->bin; ans = ans * 2 + bit for bin->dec.' },

  // Arrays (15-28)
  { id: 15, title: 'Max and min', category: 'Arrays', patternCue: 'When you see extremes, ask first: initialize to arr[0] (not 0!) to handle all-negative arrays.' },
  { id: 16, title: 'Second largest', category: 'Arrays', patternCue: 'When you see 2nd largest, ask first: maintain max1 & max2 = Integer.MIN_VALUE and skip duplicates.' },
  { id: 17, title: 'Rotate by k', category: 'Arrays', patternCue: 'When you see array rotation, ask first: k %= n, then 3-reversal trick in O(N) time, O(1) space.' },
  { id: 18, title: 'Missing number', category: 'Arrays', patternCue: 'When you see 0..N missing one, ask first: XOR all indices & values (or N*(N+1)/2 - sum).' },
  { id: 19, title: 'Move zeros', category: 'Arrays', patternCue: 'When you see in-place compaction, ask first: write-pointer w = 0 for non-zeros, fill rest with 0.' },
  { id: 20, title: 'Remove duplicates', category: 'Arrays', patternCue: 'When you see sorted array dedup, ask first: slow/fast two pointers writing when a[fast] != a[slow].' },
  { id: 21, title: 'Merge sorted arrays', category: 'Arrays', patternCue: 'When you see merging two sorted arrays, ask first: fill from the back if in-place, else two pointers.' },
  { id: 22, title: 'Single number', category: 'Arrays', patternCue: 'When you see every element appears twice except one, ask first: XOR cancels pairs (a ^ a = 0).' },
  { id: 23, title: 'Sort 0s, 1s and 2s', category: 'Arrays', patternCue: 'When you see 3-color partition, ask first: Dutch National Flag (low, mid, high pointers).' },
  { id: 24, title: 'Best time to buy and sell stock', category: 'Arrays', patternCue: 'When you see max profit with 1 tx, ask first: track minSoFar and max(profit, price - minSoFar).' },
  { id: 25, title: 'Kadane (max subarray sum)', category: 'Arrays', patternCue: 'When you see max contiguous subarray, ask first: cur = Math.max(x, cur + x); best = Math.max(best, cur).' },
  { id: 26, title: 'Max consecutive ones', category: 'Arrays', patternCue: 'When you see longest streak, ask first: increment cur on 1, reset cur = 0 on 0.' },
  { id: 27, title: 'Leaders in an array', category: 'Arrays', patternCue: 'When you see elements greater than everything to the right, ask first: scan right-to-left tracking maxRight.' },
  { id: 28, title: 'Union of two arrays', category: 'Arrays', patternCue: 'When you see union, ask first: two pointers if sorted, or LinkedHashSet/TreeSet if unsorted.' },

  // Hashing (29-34)
  { id: 29, title: 'Frequency count', category: 'Hashing', patternCue: 'When you see counts, ask first: map.put(x, map.getOrDefault(x, 0) + 1) or int[26] for lowercase.' },
  { id: 30, title: 'First non-repeating character', category: 'Hashing', patternCue: 'When you see first unique, ask first: 2 passes — build frequency array/map, then scan in original order.' },
  { id: 31, title: 'Two Sum', category: 'Hashing', patternCue: 'When you see pair sum = target, ask first: store seen value -> index in HashMap, check target - x.' },
  { id: 32, title: 'Valid anagram', category: 'Hashing', patternCue: 'When you see anagram, ask first: int[26] ++ for s, -- for t, verify all zeros.' },
  { id: 33, title: 'Contains duplicate', category: 'Hashing', patternCue: 'When you see duplicate detection, ask first: if (!set.add(x)) return true.' },
  { id: 34, title: 'Majority element', category: 'Hashing', patternCue: 'When you see > n/2 frequency, ask first: Boyer-Moore voting (candidate + count) in O(1) space.' },

  // Strings (35-43)
  { id: 35, title: 'Valid palindrome', category: 'Strings', patternCue: 'When you see string palindrome, ask first: two pointers l, r with Character.isLetterOrDigit().' },
  { id: 36, title: 'Reverse words', category: 'Strings', patternCue: 'When you see word reversal, ask first: trim().split("\\\\s+") and iterate backwards with StringBuilder.' },
  { id: 37, title: 'String compression', category: 'Strings', patternCue: 'When you see run-length encoding, ask first: count consecutive identical chars in an inner while loop.' },
  { id: 38, title: 'Longest common prefix', category: 'Strings', patternCue: 'When you see common prefix, ask first: shrink prefix while (!s.startsWith(prefix)) or sort first/last.' },
  { id: 39, title: 'Add binary', category: 'Strings', patternCue: 'When you see string addition, ask first: scan right-to-left with carry, append(sum % 2), reverse at end.' },
  { id: 40, title: 'Add strings', category: 'Strings', patternCue: 'When you see big decimal strings, ask first: same carry loop using (ch - \'0\') and base 10.' },
  { id: 41, title: 'Reverse a string without built-ins', category: 'Strings', patternCue: 'When you see manual reverse, ask first: char[] a = s.toCharArray(); swap a[l++] and a[r--].' },
  { id: 42, title: 'Count vowels + longest word', category: 'Strings', patternCue: 'When you see sentence stats, ask first: split("\\\\s+"), check "aeiouAEIOU".indexOf(c) != -1.' },
  { id: 43, title: 'String rotation check', category: 'Strings', patternCue: 'When you see rotation check, ask first: s.length() == t.length() && (s + s).contains(t).' },

  // Matrix (44-46)
  { id: 44, title: 'Transpose + rotate', category: 'Matrix', patternCue: 'When you see 90° clockwise rotation, ask first: transpose (swap [i][j] with [j][i]) then reverse each row.' },
  { id: 45, title: 'Spiral matrix', category: 'Matrix', patternCue: 'When you see spiral traversal, ask first: 4 boundaries (top, bottom, left, right) shrinking after each edge.' },
  { id: 46, title: "Pascal's triangle", category: 'Matrix', patternCue: 'When you see Pascal rows, ask first: row[j] = prev[j - 1] + prev[j], edges are 1.' },

  // Sorting, window, stack (47-54)
  { id: 47, title: 'Simple sorts (bubble/selection/insertion)', category: 'Sorting & Window', patternCue: 'When you see elementary sort, ask first: invariant of sorted prefix/suffix and exact swap condition.' },
  { id: 48, title: 'Merge sort', category: 'Sorting & Window', patternCue: 'When you see O(N log N) stable sort, ask first: divide at mid, merge two sorted halves with temp array.' },
  { id: 49, title: 'Quick sort', category: 'Sorting & Window', patternCue: 'When you see in-place partition sort, ask first: Lomuto/Hoare partition around pivot, recurse left & right.' },
  { id: 50, title: 'Custom comparator sort', category: 'Sorting & Window', patternCue: 'When you see custom order in Java, ask first: Arrays.sort(arr, (a, b) -> Integer.compare(a[0], b[0])).' },
  { id: 51, title: 'Max sum subarray of size k', category: 'Sorting & Window', patternCue: 'When you see fixed window k, ask first: add a[r], subtract a[r - k] once r >= k.' },
  { id: 52, title: 'Longest substring, no repeats', category: 'Sorting & Window', patternCue: 'When you see variable sliding window, ask first: expand r, shrink l with HashMap<Character, Integer>.' },
  { id: 53, title: 'Valid parentheses', category: 'Sorting & Window', patternCue: 'When you see nested brackets, ask first: Deque<Character> stack = new ArrayDeque<>(), match on pop.' },
  { id: 54, title: 'Next greater element', category: 'Sorting & Window', patternCue: 'When you see next greater/smaller, ask first: monotonic decreasing stack holding indices.' },

  // Prefix sums (55-56)
  { id: 55, title: 'Range sum query', category: 'Prefix Sums', patternCue: 'When you see many [L..R] sum queries, ask first: pref[i + 1] = pref[i] + a[i], ans = pref[R + 1] - pref[L].' },
  { id: 56, title: 'Subarray sum equals K', category: 'Prefix Sums', patternCue: 'When you see count subarrays with sum K, ask first: HashMap of prefixSum -> count, seed map.put(0, 1).' },

  // Bits (57-59)
  { id: 57, title: 'Count set bits', category: 'Bits', patternCue: 'When you see popcount, ask first: Brian Kernighan loop while (n != 0) { n &= (n - 1); count++; }.' },
  { id: 58, title: 'Power of two', category: 'Bits', patternCue: 'When you see power of 2, ask first: n > 0 && (n & (n - 1)) == 0.' },
  { id: 59, title: 'Check or set the kth bit', category: 'Bits', patternCue: 'When you see kth bit ops, ask first: check (n & (1 << k)) != 0, set n | (1 << k).' },

  // Scenarios (60-63)
  { id: 60, title: 'Billing or parking cost (if/else)', category: 'Scenarios', patternCue: 'When you see slab pricing, ask first: calculate each tier boundary cleanly without double-counting.' },
  { id: 61, title: 'Ranking or scheduling (custom sort)', category: 'Scenarios', patternCue: 'When you see tie-breaking or intervals, ask first: sort by end/score with Integer.compare tie-breaker.' },
  { id: 62, title: 'Full program that reads its input', category: 'Scenarios', patternCue: 'When you see SkillRack/stdin I/O, ask first: Scanner or BufferedReader + exact output format?' },
  { id: 63, title: 'Star pattern printing', category: 'Scenarios', patternCue: 'When you see ASCII patterns, ask first: write row i formula for spaces + stars before coding.' },

  // Binary search + linked list (64-68)
  { id: 64, title: 'Binary search', category: 'Search & Lists', patternCue: 'When you see sorted array search, ask first: mid = l + (r - l) / 2 to avoid overflow.' },
  { id: 65, title: 'First occurrence', category: 'Search & Lists', patternCue: 'When you see leftmost match, ask first: when a[mid] == target, record ans = mid and move r = mid - 1.' },
  { id: 66, title: 'Build a linked list', category: 'Search & Lists', patternCue: 'When you see linked list I/O, ask first: static class Node { int val; Node next; } + dummy head.' },
  { id: 67, title: 'Reverse a linked list', category: 'Search & Lists', patternCue: 'When you see list reversal, ask first: 3 pointers prev = null, cur = head, next = cur.next.' },
  { id: 68, title: 'Detect a cycle', category: 'Search & Lists', patternCue: 'When you see cycle detection, ask first: Floyd slow/fast pointers (slow = slow.next, fast = fast.next.next).' }
];

export const DSA_68_CATEGORIES: string[] = Array.from(
  new Set(DSA_68_PROBLEMS.map((p) => p.category))
);

export function buildJavaStarterForProblem(p: Dsa68Problem): string {
  return `import java.util.*;

public class Main {
  // #${p.id} ${p.title} (${p.category})
  // Cue: ${p.patternCue}
  public static void main(String[] args) {
    Scanner sc = new Scanner(System.in);
    if (!sc.hasNext()) {
      System.out.println("Ready for #${p.id}: ${p.title}");
      return;
    }
    // Read input from the Input tab (stdin) and write your Java solution below:
    String first = sc.nextLine();
    System.out.println("Input: " + first);
  }
}
`;
}
