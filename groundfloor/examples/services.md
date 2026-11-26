# Ground Floor — Service Practice

## M1 — Supervised services

### Ground Floor

#### GF.1 — A small program, supervised

**Build:** Write a continuously running program and a systemd unit that supervises it. Work in your lab VM, using VSCodium and a separate terminal.

**Contract:**
- The program prints the current time every five seconds.
- The service runs under a dedicated unprivileged account.
- The service restarts after an unexpected process failure.

**Done when:**
- Record timestamps, service identity and restart behavior from your lab.

**If stuck:** First nudge: start by making the program run directly in your lab terminal. Stronger: test process behavior separately from service configuration.
