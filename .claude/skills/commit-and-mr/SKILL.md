---
name: commit-and-mr
description: Commit finished work and open a merge request (a GitHub pull request) for it. Use at the end of EVERY task in this repository that changed files (code, data, styles, docs), without waiting to be asked, and whenever the user says "commit", "create MR", "open a PR" or "ship it". Do not use for tasks that changed nothing.
---

# Commit and open a merge request

In this repository every finished change is committed and gets a merge request. Do this as the last step of any task that changed files; do not ask first and do not leave work uncommitted. "MR" means a GitHub pull request here (`origin` is on GitHub, so use `gh`).

## Steps

1. **Check the work.** Run `python3 scripts/validate.py`; it must end with `OK`. If JavaScript changed, run `node --check` on each changed file. Fix failures before going on. If something could not be checked, say so in the MR description.

2. **Check the identity.** This repository is public. `git config user.name` and `git config user.email` must be the repository's GitHub noreply identity, never a real name or a personal email address. If they are anything else, stop and tell the user instead of committing.

3. **Check what goes in.** Read `git status --short` and the diff. Nothing may contain a real name, a personal email address, a local user name or a home-directory path. Do not add `reference/`, secrets, local settings (`.claude/settings.local.json`) or scratch files. Stage files by name when anything unrelated is lying around.

4. **Be on a branch.** Never commit to `main`. If the current branch is `main`, or its pull request is already merged or closed (`gh pr view --json state`), update `main` and create a new branch from it: `feature/<short-topic>` for new things, `fix/<short-topic>` for corrections. Carry uncommitted changes over with the checkout.

5. **Commit.** One commit per coherent change. The subject is an imperative sentence of at most about 70 characters that says what changed ("Add …", "Fix …", "Remove …"); the body says why and lists the main points. End the message with the attribution lines the session asks for.

6. **Push.** `git push -u origin <branch>`. Never force-push and never push to `main`.

7. **Open the merge request.** If the branch has no open pull request: `gh pr create --base main --title "<commit subject>" --body-file <file>`. Write the body to a file in the scratch directory first; do not pass it inline through nested heredocs. If the branch already has an open pull request, the push updated it: add a comment only when the new commit changes what the description says.

   The description has these parts, in plain sentences:
   - **What**: what the reader will see that is different.
   - **Code**: the files or mechanisms worth knowing about, when it is not obvious.
   - **Checked**: what was actually run or looked at.
   - **Not checked**: anything left unverified, stated plainly.

8. **Report.** Give the user the pull request link, the commit, and anything that was not checked. Do not merge the pull request; merging is the user's decision.

## When not to go through with it

- The validator fails and the failure cannot be fixed within the task: commit nothing, report the failure.
- The change is half done because the user's answer is needed: say what is missing instead of committing a broken state.
- The user said for this task not to commit or not to open a merge request: their word for the task wins.
