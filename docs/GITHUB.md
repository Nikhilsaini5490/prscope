# PRScope on GitHub

[Live reviewer](https://nikhilsaini5490.github.io/prscope/) · [Workflow runs](https://github.com/Nikhilsaini5490/prscope/actions)

## Automated checks

- **Verify PRScope** runs the Java checks, creates two Git commits in a temporary example repo, runs the offline Docker repair loop and checks the patch with Git. Download **prscope-docker-example** from the run to inspect the JSON report and patch. A second job checks Java, the offline export and Git on Windows.
- **PRScope review** runs when a pull request opens or changes. It compares committed Java sources against the merge base. A change under `examples/shop/src` also triggers an isolated test and repair run.
- **Publish PRScope** tests the web and JVM engines and builds the desktop ZIP before publishing the website on pushes to main. To deploy a fork, select **Settings → Pages → GitHub Actions** and update the public links for your fork.

## Build the browser client

Use Node.js 22 with npm and Git. From the project root run the following commands.

```sh
cd live
npm ci
npm test
npm run build
```

Serve `live/dist` over HTTP. For example, run `jwebserver -p 8000 -d "$PWD/dist"` from the live directory with JDK 21 installed. Open [localhost:8000](http://localhost:8000/). A local build includes the web client only. The Pages build adds the desktop ZIP. The separate `java Build.java export` command generates a viewer for the JVM examples.

The browser imports a single file or scans up to ten modified or renamed Java files from the first 100 changed files, up to 120 KB. It uses the merge base and PR head reported by GitHub. File contents are requested from GitHub without credentials. If a fork is gone, the file exceeds the limit or GitHub rate limits requests, open the files manually. Pasted source and uploaded reports stay in the browser.

## See a real pull request

In a clone of your own repository or fork, start a branch from main. These commands use the GitHub CLI with write access.

```powershell
git switch -c demo/free-shipping
```

In `examples/shop/src/main/java/shop/Shipping.java`, change `FREE_FROM = 1000` to `FREE_FROM = 500`. On the return line, change `subtotal >= FREE_FROM` to `subtotal > FREE_FROM`. Keep the six test files unchanged.

```powershell
git add examples/shop/src/main/java/shop/Shipping.java
git commit -m "Lower the free shipping threshold"
git push -u origin demo/free-shipping
gh pr create --base main --title "Lower the free shipping threshold" --body "Exercise the checkout regression and repair workflow."
```

The PR workflow loads the reviewer from the base and fetches the head as Git objects. The default job analyzes the engine. Edits under examples/shop/src trigger the Docker check as well. The PR check stays red while the committed code fails, even if a proposed change passes. Open the run for its job summary. Under **Actions → PRScope review → Artifacts**, download prscope-results and extract it. Open review.json with the dashboard's **Open report** button. For the shop, Docker reports one aggregate suite result for each attempt.

Inspect candidate.patch before applying it to the same head. Copy it to the project root and use the following commands.

```powershell
git apply --check candidate.patch
git apply candidate.patch
git diff
git add examples/shop/src/main/java/shop/Shipping.java
git commit -m "Include the exact threshold in free shipping"
git push
```

The new commit should pass. The reviewer never pushes its own patch, changes tests or merges a PR. Close this example PR when finished if you want to keep the original shop unchanged.
