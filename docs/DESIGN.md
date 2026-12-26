# How the review works

## Components

| Java type | Responsibility |
| --- | --- |
| Snapshot | Resolve Git refs to commit IDs and read tracked UTF-8 Java blobs without checking out branches. |
| Analyzer | Parse and attribute methods with javac, collect call edges, compare methods and perform reverse breadth-first traversal. |
| Review | Gate test runs, control the repair budget and generate immutable report records. |
| Repairs | Build candidate edits from comparison expressions or a local model and construct a unified diff. |
| Suite | Execute packaged examples locally or run a Docker test suite on external snapshots. |
| Demo | Generate three sample revisions and precompute the shipping probe from compiled Java. |
| Main | Parse CLI options, write review artifacts and serve the local dashboard. |
| LocalCompare | Accept same-origin Java comparisons from the local editor and return compiler results without running user code. |
| web | Display the graph, checks and patch with plain HTML, SVG, CSS and JavaScript. |

## Change impact

The JDK compiler resolves method calls, constructor invocations and method references to symbols. Method IDs include the declaring type and signature, so an edit to f(int) need not flag a caller of f(long). PRScope compares normalized method trees and outgoing calls. It joins the base and head reverse graphs to retain reachability for deleted methods.

A multi-source breadth-first search starts at every changed method. Each visited method carries its shortest distance to a changed method. A visited map prevents loops in recursive code. After indexing, the traversal costs O(V + E) time for V methods and E call edges. Building the sorted indexes and compiler attribution have separate costs.

The graph is a static approximation. A change to a constant alone, overrides selected dynamically, reflection, generated methods, lambdas in field initializers and missing classes can evade it. Inspect compiler warnings. A clean graph does not establish safety. For readability the picture shows up to three nodes per level and four levels. The selector shows up to 500 affected methods. The JSON holds the complete computed result.

## Repair decisions

1. Verify that test sources are identical and compiler attribution is usable.
2. Run the base checks. If the base fails, stop and report a blocked review.
3. Run the same checks on the proposed revision. If they pass, leave it alone.
4. Start each candidate from the untouched head, restrict the edit to a changed production method and re-run the suite. Rules enumerate alternate comparison operators. Ollama and vLLM use failure feedback and related method names.
5. Only emit a patch for a passing candidate. Keep the original CI gate red until the developer commits the fix and the tests pass on that revision.

The demo changes a threshold and an operator. The first trial changes the negative subtotal guard, so two tests still fail. The second changes the threshold comparison, keeping the new amount. A test suite can miss bugs or reward an incorrect edit. A passing patch remains a proposal.

## Isolation and privacy

The compiler reads Git objects on the host with processing disabled, an empty user classpath and input size limits. Analysis is not full isolation against adversarial compiler input. The reviewer accepts at most 300 Java files, 256 KB per file and 3 MB of source per revision. The accepted path syntax deliberately excludes symlinks, spaces and unusual file names. The Git tree listing and subprocess logs also have caps.

Only the bundled, trusted examples execute directly on the host. Build PRScope itself from trusted sources. For Git snapshots, each test container gets only a read-only staging folder. No .git directory, host Docker socket, credentials or project build scripts are mounted. The container has no external network, all Linux capabilities dropped, one CPU, 640 MB of memory, 128 processes, temporary scratch space and a 55-second timeout. Docker shares a kernel and is not a complete hostile-code boundary. Run unfamiliar code only on an isolated disposable runner. Do not use a persistent self-hosted runner for public PRs.

Reports can contain source excerpts, test logs and model output. Keep sensitive reports local. Open report reads JSON in browser memory and never uploads it. A report from another person is untrusted. Only apply a patch after inspecting its content and verifying the target commit. The GitHub workflow requests read-only contents, stores artifacts for five days and never merges or writes to a branch. A separate metadata-only workflow updates a PR summary comment.

## Measurements

The CLI emits the latest duration, number of affected methods, model token count, number of test runs and an indicator for a test-passing patch. Each metric describes a single Git review. To inspect them, run the review with --serve, then open http://127.0.0.1:8787/metrics. Optionally start a local Prometheus binary using monitoring/prometheus.yml and import monitoring/grafana.json in Grafana with your local Prometheus data source. These are optional configuration files. There is no hosted monitoring account or server.

The project cannot infer saved engineering time or salary from a successful test. A defensible evaluation would compare manual review time against assisted review time on the same types of bugs, including time spent rejecting bad suggestions.

## References

- [JDK compiler API](https://docs.oracle.com/en/java/javase/21/docs/api/jdk.compiler/com/sun/source/util/JavacTask.html)
- [JDK Trees API](https://docs.oracle.com/en/java/javase/21/docs/api/jdk.compiler/com/sun/source/util/Trees.html)
- [Docker network isolation](https://docs.docker.com/engine/network/drivers/none/) and [resource constraints](https://docs.docker.com/engine/containers/resource_constraints/)
- [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use)
- [Ollama generate API](https://docs.ollama.com/api/generate)
