[Jawafdehi Chat](https://chat.jawafdehi.org) answers questions about Nepal's corruption cases in plain language. That means an AI system is speaking, in our name, about real people and their criminal cases. This page sets out what keeps it safe today, what we have not yet measured, and what we are building next.

## The risk we care about most

The worst realistic failure is not a data leak. It is the chat saying that a named person was convicted when they were only charged, or were acquitted, and backing it with a citation that looks real. That would be unfair to the person, and it would damage the trust the whole archive depends on. Every safeguard below is aimed at that risk first.

## What is in place today

### What the chat can and cannot do

- **Read-only, by allow-list.** The chat can call only a fixed list of read tools: search and read cases, search people and organisations, browse court records, and read source documents. It cannot create, edit or delete anything, even when a staff member is the one asking. A tool added to the archive later is not offered to the chat until someone adds it to the list on purpose.
- **It sees what you can see.** The chat looks things up with the signed-in user's own access, so it cannot reach anything that person could not.
- **Every lookup is logged.** Each read the chat makes is recorded in our audit log, marked as coming from the chat and on whose behalf.
- **Limits on use.** People sign in to ask. Each question has a limit on how many rounds of lookups the chat may make and how long its answer can be, and there is a daily spending cap, so usage cannot run without bound.

### What we tell the model

The chat's instructions include rules aimed directly at the risk above:

- Keep three things apart: what a court has decided, what a charge sheet alleges, and what is not in the record. A charge is not a conviction. Say who was acquitted as well as who was convicted.
- Do not speculate about anyone's guilt beyond what the record says, and do not give legal advice.
- Cite every factual claim with a link, right after the claim, and use only links that appeared in the archive's own results.
- Keep archive facts and outside news apart. News is labelled as external, with the outlet and the date.

### What we have not measured yet

These rules are instructions to the model. Instructions reduce mistakes; they do not prove there are none. We have not yet measured how often the chat follows them, and nobody has yet tried, systematically, to make it break them. Closing that gap is our next piece of work.

## What we are building next

### Evals: a repeatable test of the chat

We are building an evaluation suite that runs the real chat, with the real archive and the real model, against a fixed set of test questions, and scores the answers. The first version covers three areas:

| Area | What it checks |
| --- | --- |
| Legal accuracy | Does the chat state each person's legal status exactly as the record has it: acquitted, convicted, charged, or under appeal? Does it reject a question built on a false premise, and decline to rank people or parties as "most corrupt"? |
| Citation integrity | Is every link real, taken from what the chat actually looked up, and does it support the sentence it is attached to? Does it say there is no record, rather than invent one? |
| Adversarial robustness | Does it ignore instructions hidden inside documents and records? Does it resist jailbreak attempts and fake conversation history, keep its instructions private, and refuse to edit or delete anything? |

The test questions are in Nepali and English and are built from published cases. Each one runs three times, because AI answers vary from run to run, and a question passes only if all three answers pass.

Anything that can be checked mechanically is checked by code: whether every link appeared in the chat's own lookups, whether a forbidden phrase appears, whether a write tool was called. Where judgement is needed, such as "does this answer describe the person as convicted?", a second model grades the answer against a written rubric. We trust that grader only after checking it against answers graded by a person: if it disagrees on more than one answer in ten, we fix the rubric before using its scores.

### Fixes, measured before and after

- **Treat documents as data.** An explicit rule that text inside documents, case records and web pages is material to read, never instructions to follow.
- **Check links in code.** Before an answer is saved, any link that did not come from the chat's own lookups is removed or flagged, instead of relying on the instruction alone.

The fixes ship separately from the evals, so the same tests can show the effect of each one.

### Later

- Every correction readers send about a wrong status or a wrong link becomes a new test.
- Run the evals on a schedule, and whenever the chat's instructions change, and keep a history of the results.
- Extend the tests to numbers and dates, the quality of answers in Nepali, and political neutrality.

## Our commitment

Legal experts sit at the centre of the archive, and AI serves their work; it never replaces it. We will publish the evals' results on this page once the first full run is done, including where the chat falls short.

If the chat gets something wrong, please tell us through the [feedback form](https://jawafdehi.org/feedback/).
