# Reproducing a shipping regression

Use **Reviews** in the web app to open the recorded shipping example, or run `java Build.java demo --open` for a fresh Java run.

## Two-minute demo

1. Start with the slider at ₹499 and move to ₹500. Show the extra ₹49 fee. At ₹501 the defect disappears.
2. Select Shipping.fee and follow the graph to Receipt.invoice. Explain the difference between direct and transitive callers.
3. Open Pull request in Test runs. Read the expected and actual invoice amounts. Open Candidate 1 to show how a plausible change fails.
4. Show the single-character fix in Candidate 2 and six passing checks. Explain why merging still needs a human.
5. Switch to the rounding example. Explain why refusing an unsupported fix is useful.
6. If you have time, run the sample Git review and open the generated JSON. That demonstrates that the engine can read two real Git revisions independently of the hosted dashboard.

## Design decisions

**Why use a compiler instead of regular expressions?** A compiler gives structured methods and resolves names to declared symbols. A text match can confuse overloads, comments and unrelated classes.

**Why use BFS?** The graph shows callers in order of their minimum distance from the change. A visited map handles recursion. The traversal is linear in the graph size after indexing.

**Why test the base first?** If the same test already fails before the change, the reviewer cannot confidently attribute that failure to this pull request.

**Why keep a rules baseline?** It is reproducible and free to run. A model should beat a simple baseline on a held-out set to demonstrate a benefit.

**How can a passing patch still be wrong?** The tests may miss another input. A patch could also hardcode one answer. Independent regression checks and code review reduce that risk.

**What is actually AI here?** The optional Ollama and vLLM adapters ask a pretrained Qwen coding model for a one-line edit. The public examples use compiler-derived comparison edits. No SFT or DPO training is included.
