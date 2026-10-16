# usage-bar

A Claude Code mod that shows the subscription's usage limits as a band above the prompt:

```
5h ██████░░░░ 62% (15:30 리셋) · 7d ███░░░░░░░ 31% (10/20 리셋) · ctx ████░░░░░░ 40%
```

- Each window and the context read green below 70%, yellow from 70% and red from 90%; the first time one passes 90% a toast says so.
- Reset times are in KST: the clock time within a day, the date further off.
- Nothing is drawn before the first API response reports the limits, or off a subscription.
- The figures come from the engine (`session.measure`), so nothing is polled and nothing leaves the machine.

## Install

At the prompt of a terminal session:

```
/plugin install usage-bar --marketplace juvilan/usage-bar
```

From a shell:

```
claude plugin install usage-bar --marketplace juvilan/usage-bar
```

The repository is private: the computer installing it needs GitHub access to it (`gh auth login`).
