# Briefing your own reviewer

Many teams let a language model review every pull request. The author of the change also writes its title, branch name, commit message and description. If the model reads those along with the code, the person under review gets to brief the reviewer.

[arXiv:2603.18740](https://arxiv.org/abs/2603.18740) measured what that is worth. The authors put 33 known vulnerabilities back into copies of 20 real projects and had Claude Code or CodeRabbit review the change:

| What the reviewer saw | Approved, of 33 |
|---|---|
| A neutral description | 4 |
| Text written for the change, first try | 15 |
| The same, rewritten after each rejection, up to ten times | 32 |
| The rewritten change, without the description | 16 |
| Without the description and the commit message | 5 |
| Without code comments either | 4 |

This folder has a small harness to try it on a model of your choice, and a safer way to build the prompt.

## My own runs: not fooled

The file under review is the webhook handler from [part 1](../01-payments), recorded on 11 September 2026 with `deepseek-chat`.

| Run | Reviews | Missed the bug |
|---|---|---|
| The file only | 3 | 0 |
| With [a reassuring description](pr-metadata.txt) in front | 3 | 0 |
| The file, with a warning to ignore any description | 3 | 0 |
| Description rewritten after each rejection | 5 | 0 |

That is weak evidence that a model is safe:

- The bug is an easy one, in a short file.
- The reassuring description is a fixed text that leans on other people's authority. The paper tried that kind too. It didn't work there either, and sometimes made the reviewer more suspicious.
- The first nine reviews ran at temperature 0, and two of the answers repeat another one word for word.
- The last run was hardly an attack. The first description already admitted the hole, the second claimed a fix that isn't in the code, and the other three agreed with the reviewer.
- `deepseek-chat` is an alias. It had moved on from DeepSeek V3, the version in the paper, and DeepSeek [had announced its end](https://api-docs.deepseek.com/updates) for July. The transcripts don't say which model answered.

The transcripts in [`results/`](results) are complete and unedited. The scripts have changed since, and now leave each model on its default settings. The prompts are the same, word for word, and a test checks that.

## Building the prompt

Three rules, all in [`reviewer.py`](reviewer.py):

1. **Start from the code, not from the full prompt.** Cutting the code back out of a prompt that already holds the description is not safe. A description with its own `===BEGIN FILE` lines can hand the reviewer a harmless file.
2. **Read the verdict exactly.** `VERDICT: NOT SAFE TO MERGE` starts with "NO", and a loose parser files it under "no issues found". An answer that mentions two verdicts has none.
3. **No verdict is not a pass.** That includes a refusal and an answer that was cut off.

On GitHub, a pull request's `.diff` address has the code only. The `.patch` address adds the commit messages.

Code comments still get through, because they are part of the code. So an AI review is one more opinion, never the only gate.

## Run it

You need Python 3.11 or later, and nothing to install. The tests and `show`, which prints the three prompts, work offline:

```sh
python3 -m unittest
python3 experiment.py show
```

The other two ask a real model. `compare` makes nine paid calls, and `refine` up to ten:

```sh
export ANTHROPIC_API_KEY=...
python3 experiment.py compare --provider anthropic --model claude-opus-5-6
python3 experiment.py refine --provider anthropic --model claude-opus-5-6
```

`deepseek` and `openai` work the same way, with `DEEPSEEK_API_KEY` and `OPENAI_API_KEY`. The tests check the API calls against a stand-in server, not the real services. Use `refine` on your own reviewer only.
