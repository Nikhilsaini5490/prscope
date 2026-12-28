# PRScope repair ranking

Run from the repository root after pulling main, with Docker Desktop and JDK 21. Run java Build.java sample once if build/sample-repo is missing.

    java Build.java review --repo build/sample-repo --scope examples/shop --base main --head HEAD --repair ranked --serve --open

The default launcher still uses rules. Ranked mode sorts existing edits by a logistic model before Docker attempts up to three. The features are candidate and current line membership in base source, a line number in the test feedback and identifier overlap. Only relative scores matter, so the intercept cancels out.

## Reproduce the benchmark

From training/ install numpy and scikit-learn and run python train.py. Compare metrics.json with the W array in RepairRanker.java before deploying retrained coefficients. Each case has one seeded mutation among five comparisons. The holdout uses different identifier prefixes but the same generator. Simulated test hints are deliberately correlated with the correct edit.

|Order|First choice / 500|Within three / 500|
|---|---:|---:|
|Source order|106|312|
|Prefer a line present in base|345|419|
|Learned ranker|481|500|

These are synthetic retrieval results. No Java execution is involved in this benchmark. Real logs may omit identifiers and line numbers. Correct repairs may be absent from the candidates. Validate on independent repositories before claiming generalization.

## Experimental Qwen training

[Open GPU notebook](https://colab.research.google.com/github/Nikhilsaini5490/prscope/blob/main/training/Qwen.ipynb). Choose a free CUDA runtime if available. Run cells in order. Start with --cases 16 for a smoke run. The default is 2000 synthetic pairs. Use --size 7B only if sufficient GPU memory is available. The notebook downloads public model weights and uses synthetic data only. No API key or private code is required.

The Qwen pairs use explicit bug locations, unlike the noisy ranker inputs. The rejected response changes a different comparison. The script scores 50 held-out examples before training and after each stage. It saves SFT and DPO adapters separately. Download them before the runtime ends. GPU execution and compatibility are unverified. This exercise teaches a narrow edit format. The Java app uses the small ranker directly, and does not automatically serve these adapters.
