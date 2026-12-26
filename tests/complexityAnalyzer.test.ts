import { describe, expect, it } from 'vitest';
import { analyzeComplexity } from '../extension/src/panel/complexityAnalyzer';

describe('Static Time & Space Complexity Analyzer', () => {
  it('classifies fixed constant-bound loops as O(1) time and O(1) space', () => {
    const java = `public class Main {\n  public static void main(String[] args) {\n    int sum = 0;\n    for (int i = 0; i < 26; i++) sum += i;\n    System.out.println(sum);\n  }\n}`;
    const res = analyzeComplexity(java, 'java');
    expect(res.time).toBe('O(1)');
    expect(res.space).toBe('O(1)');
  });

  it('classifies binary search as O(log N) time and O(1) space', () => {
    const java = `int binarySearch(int[] a, int target) {\n  int low = 0, high = a.length - 1;\n  while (low <= high) {\n    int mid = low + (high - low) / 2;\n    if (a[mid] == target) return mid;\n    if (a[mid] < target) low = mid + 1;\n    else high = mid - 1;\n  }\n  return -1;\n}`;
    const res = analyzeComplexity(java, 'java');
    expect(res.time).toBe('O(log N)');
    expect(res.space).toBe('O(1)');
  });

  it('classifies single linear loop with StringBuilder as O(N) time and O(N) space', () => {
    const java = `StringBuilder sb = new StringBuilder();\nfor (int i = 0; i < s.length(); i++) {\n  sb.append(s.charAt(i));\n}`;
    const res = analyzeComplexity(java, 'java');
    expect(res.time).toBe('O(N)');
    expect(res.space).toBe('O(N)');
  });

  it('catches immutable string concatenation inside a Java loop as O(N²) time and O(N) space', () => {
    const java = `String result = "";\nfor (int i = 0; i < s.length(); i++) {\n  result += s.charAt(i);\n}`;
    const res = analyzeComplexity(java, 'java');
    expect(res.time).toBe('O(N²)');
    expect(res.space).toBe('O(N)');
  });

  it('does not multiply two sequential non-nested loops', () => {
    const py = `for x in arr:\n    print(x)\nfor y in arr:\n    print(y)\n`;
    const res = analyzeComplexity(py, 'python');
    expect(res.time).toBe('O(N)');
    expect(res.space).toBe('O(1)');
  });

  it('recognizes sliding-window inner while as amortized O(N) instead of O(N²)', () => {
    const js = `let left = 0, sum = 0;\nfor (let right = 0; right < nums.length; right++) {\n  sum += nums[right];\n  while (sum > k) {\n    sum -= nums[left];\n    left++;\n  }\n}`;
    const res = analyzeComplexity(js, 'javascript');
    expect(res.time).toBe('O(N)');
    expect(res.space).toBe('O(1)');
  });

  it('recognizes divide-and-conquer Merge Sort as O(N log N) time and O(log N) stack space', () => {
    const cpp = `void mergeSort(int a[], int l, int r) {\n  if (l >= r) return;\n  int mid = l + (r - l) / 2;\n  mergeSort(a, l, mid);\n  mergeSort(a, mid + 1, r);\n}`;
    const res = analyzeComplexity(cpp, 'cpp');
    expect(res.time).toBe('O(N log N)');
    expect(res.space).toBe('O(log N)');
  });

  it('recognizes naive Fibonacci recursion as O(2^N) time and O(N) stack space', () => {
    const py = `def fib(n):\n    if n <= 1:\n        return n\n    return fib(n - 1) + fib(n - 2)\n`;
    const res = analyzeComplexity(py, 'python');
    expect(res.time).toBe('O(2^N)');
    expect(res.space).toBe('O(N)');
  });

  it('recognizes 2D DP table as O(N²) time and O(N·M) space', () => {
    const java = `int[][] dp = new int[n][m];\nfor (int i = 0; i < n; i++) {\n  for (int j = 0; j < m; j++) {\n    dp[i][j] = i + j;\n  }\n}`;
    const res = analyzeComplexity(java, 'java');
    expect(res.time).toBe('O(N²)');
    expect(res.space).toBe('O(N·M)');
  });

  it('classifies countdown loops from n to 0 as O(N), not O(1)', () => {
    const code = `for (int i = n; i > 0; i--) { sum += i; }`;
    const res = analyzeComplexity(code, 'java');
    expect(res.time).toBe('O(N)');
  });
});
