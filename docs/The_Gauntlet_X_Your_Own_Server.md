# The Gauntlet X — Your Own Server: Run It, Reach It, Look After It

## A short research guide in four modules: software, then the network, then WireGuard, then the hardware and the people who trust it

This volume continues the numbering from *The Gauntlet IX*. It isolates one goal:

> **An app runs on a computer you own. The people you invited can use it from anywhere, and nobody else can. If the computer dies, their work doesn't.**

It is a guide for researching and learning, so **you do all implementation yourself.** This file gives you the questions, the order, the choices and the proof.

### The whole thing on one page

```
 someone you          the internet            your home
 invited              ────────────            ─────────
 ────────
                 ┌── M88  a guarded door ──┐
  browser ───────┤   (a name + a sign-in)  ├──▶  M87  one small server
                 │                         │      app · user · firewall
  device ────────┴── M89  a private tunnel ┘             │
                     (WireGuard)                         │
                                                  M90  the box it runs on,
                                                  its own network, its backups
```

| Module | The question it answers | What you have at the end |
|---|---|---|
| [M87](#m87) (S) | What is a server, and who may do what on it? | An app that starts by itself, and refuses the wrong person |
| [M88](#m88) (S) | How does a request get from there to here? | A web address only invited people get past |
| [M89](#m89) (M) | How do two machines trust each other with no middleman? | A WireGuard tunnel you built by hand, and can revoke |
| [M90](#m90) (M) | What do I owe the people using it? | A separated network plan, and a restore you've actually done |

### One idea to carry through

Three questions sound alike and have different answers. Every module comes back to them.

- **Discoverable:** can someone tell it exists?
- **Reachable:** can their device connect to it?
- **Authorized:** will it let them do this?

Hiding is about the first. Networks and firewalls handle the second. Only your app can fully handle the third.

### What you build on

One deliberately boring app, used in all four modules: **the Shelf**. It has two users, and each user has notes. A note is private or shared. One route lists notes and one route opens a note by its id. Use any language. OSL comes later, once the Shelf has survived.

**You need no new hardware.** M87–M89 run in throwaway Ubuntu virtual machines on your Mac. [Multipass](https://documentation.ubuntu.com/server/how-to/virtualisation/multipass/) is one simple way to make them. When you break one, delete it and make another.

### How to work through it

- **One sitting is one research box, or one step of a slow walk.** Then stop. Do the modules in order.
- **When the timer ends, write one sentence that answers the question.** Anything interesting that doesn't answer it gets one line in the parking lot.
- **Security has no natural finish line, so this guide draws one.** Each module's measure ritual ends with "Enough for now". When those lines are true, you're done.
- **Run a check once, and write down the result and the date.** Run it again when something changes, not when you feel unsure.

### Research plan at a glance

Thirteen boxes, about five and three quarter hours of reading in total.

| Module | Question | Minutes |
|---|---|---|
| M87 | What is listening, and to whom? | 25 |
| M87 | How does an SSH key prove who I am? | 25 |
| M87 | What should the app's own user be allowed to do? | 25 |
| M87 | Why isn't being signed in enough? | 25 |
| M88 | What does my router do with a connection it didn't expect? | 25 |
| M88 | What do DNS and TLS each promise? | 25 |
| M88 | How do strangers find a server nobody announced? | 25 |
| M88 | What does a tunnel protect, and who can see inside? | 25 |
| M89 | What do WireGuard's keys and `AllowedIPs` do? | 45 (deep) |
| M89 | How do two machines behind home routers find each other? | 25 |
| M90 | What am I protecting, and from whom? | 25 |
| M90 | How do I keep one network out of another? | 25 |
| M90 | What makes a backup survive a break-in? | 25 |

### Safety boundary

Scan, probe and break **only machines you own**. Use made-up notes in every lab. Nobody's real reading, writing or recordings go on this server until the [closing drill](#closing-test-volume-x) passes.

---

<a id="m87"></a>
# M87 — One Small Server · Linux, SSH, services & permissions · (S)

> **Story.** As someone who wants to host things for other people, I want to run one app on a Linux machine and know who can do what on it, so that a server stops being a mystery.
>
> **MVP.** The Shelf runs on an Ubuntu virtual machine as its own user, comes back after a reboot, and refuses to show one user's private note to another.
>
> **Acceptance criteria.**
> - After a reboot, the app is running without you signing in.
> - You sign in with an SSH key, and passwords are refused.
> - You can name every program listening for connections, and say why it's there.
> - User A asks for user B's private note by its id, and is refused by the server.

## Ground Floor — A program, waiting at a numbered door

*Read this before the Briefing. It assumes you can write a small web server. It does not assume you've looked after a Linux machine. Use a throwaway virtual machine.*

### GF.1 — The picture first

```
        the machine
        ┌──────────────────────────────────────────┐
  ──────┼─▶ firewall ──▶ port 22    SSH (you)      │
        │           └──▶ port 3000  the Shelf      │
        │                            │ runs as     │
        │                            ▼             │
        │                   a user with few rights │
        └──────────────────────────────────────────┘
```

A server is an ordinary program that waits for connections. A **port** is the number it waits at. The word is also used for the computer the program runs on.

### GF.2 — Two addresses that mean different things

**Look up:** `127.0.0.1` and `0.0.0.0` when a program *listens* on them.

**Do:** run a tiny web server on each in turn. Try to open it from inside the virtual machine, then from your Mac.

### GF.3 — See what's listening

**Look up:** `ss -tlnp`, and what each letter asks for.

**Do:** run it before and after you start your web server. Find the new line.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Close the terminal your server was started from.** Is it still running? That's the first decision.
2. **Check which user the program runs as.** What else could that user read? That's the third research target.
3. **Ask for a note by changing the id in the address bar.** Did anything stop you? That's M87's second trap.

### GF.5 — Hand-off: what's yours in M87

| Ground Floor left this… | M87 asks you to… |
|---|---|
| A program that dies with its terminal | A service that starts at boot |
| A program running as you | One running as a user that can do very little |
| Any note, to anyone who asks | A check on every request |

### GF.6 — Check yourself before moving on

- What's the difference between a port and a program?
- Which address makes a program reachable only from its own machine?

## Briefing

There are three layers of "who may do what", and they don't replace each other:

| Layer | Decides | Example |
|---|---|---|
| Firewall | Which connections arrive | Port 3000 is closed to outsiders |
| Operating system | What a running program can touch | The Shelf can't read your home folder |
| Your app | What a signed-in person may see | B's private note is B's |

The layers assume each other can fail. If someone breaks your app, its limited user is what keeps the damage small.

## The trap

1. **Turning on the firewall before allowing SSH.** You lock yourself out. Multipass's own shell uses SSH too. Do it once on purpose, in a machine you can delete.
2. **Mistaking "signed in" for "allowed".** Hiding a button in the page protects nothing, because anyone can send the request without the page.
3. **Trusting the firewall with Docker.** Ports published by Docker [go around `ufw`'s rules](https://docs.docker.com/engine/network/packet-filtering-firewalls/).
4. **Letting the web server hand out your secrets.** If the folder it serves holds `.env` or `.git`, anyone can ask for them, and [bots do](#one-server-24-hours).

## The feature

- An Ubuntu machine you can rebuild from your own written steps.
- Key-only SSH, a firewall that refuses by default, and automatic security updates.
- The Shelf as a service with its own user.
- One permission check in the server, used by every route that touches a note.

## Decision map

1. **What keeps the app running?** A `systemd` service · a container.
   *Forcing:* for each one, who restarts it at boot, and which user does it run as?
2. **Where does it listen?** Only on its own machine · on every address.
   *Forcing:* M88 will put a door in front of it. Who could walk around that door?
3. **What does A see when asking for B's note?** "Not allowed" · "not found".
   *Forcing:* which one tells A that the note exists?

## Research targets

- **What is listening, and to whom? — 25 min.**
  Start with MDN's [What is a web server?](https://developer.mozilla.org/en-US/docs/Learn_web_development/Howto/Web_mechanics/What_is_a_web_server), then read about `ss` and Ubuntu's [firewall page](https://ubuntu.com/server/docs/how-to/security/firewalls/).
  **Done when:** you can explain every line of `ss -tlnp` on your machine.
- **How does an SSH key prove who I am? — 25 min.**
  Read Ubuntu's [OpenSSH server](https://ubuntu.com/server/docs/how-to/security/openssh-server/) page.
  **Done when:** you can say which half of the key stays on your Mac, and why the server doesn't need it.
- **What should the app's own user be allowed to do? — 25 min.**
  Read [Service sandboxing](https://wiki.debian.org/ServiceSandboxing), and try `systemd-analyze security` on your service.
  **Done when:** you have picked three restrictions and can say what each one stops. Don't chase the score.
- **Why isn't being signed in enough? — 25 min.**
  Read OWASP's [Insecure Direct Object Reference Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Insecure_Direct_Object_Reference_Prevention_Cheat_Sheet.html).
  **Done when:** you can explain what you saw in GF.4, and why unguessable ids alone don't fix it.

## Out of scope

Kubernetes, building your own password system beyond the lab, intrusion detection, comparing Linux distributions. → parking lot.

## Measure ritual

Reboot the machine and touch nothing.

Then read your own evidence: find your last sign-in with `journalctl -u ssh`, and one refused password beside it.

**Numbers:** seconds until the Shelf answers, programs listening that you can't explain (must be **0**), and private notes A can open that belong to B (must be **0**).

**Enough for now:** both zeros are zero, and passwords are refused over SSH. Write the date and stop.

## Hint ladder

<details><summary>It works inside the machine but not from my Mac</summary>

**Orient:** did your request arrive and get refused, or never arrive at all?

**Approach:** check in order: which address is it listening on, what does the firewall allow, and which address are you typing?

</details>

<details><summary>It works when I start it, but not as a service</summary>

**Orient:** what did your terminal give the program that the service doesn't?

**Approach:** compare the user, the folder it starts in, and the environment variables. Read the service's own log with `journalctl`.

</details>

## The slow walk

1. Make the virtual machine and sign in with a key. **Check:** a password is refused.
2. Allow SSH, then turn the firewall on. **Check:** open a second session before closing the first.
3. Run the Shelf by hand.
4. Give it its own user and make it a service. **Check:** reboot.
5. Add the permission check. **Check:** ask for B's note as A, without using the page.
6. Write your steps down, delete the machine, and rebuild it from them.

## Prove it — the three rooms

- **Interview:** what happens between "the machine has power" and "the Shelf answers"?
- **Design review:** someone says "the firewall keeps us safe". Show which problem it can't see.
- **Meetup:** "I deleted my server and had it back from my own notes."

**Reach-back:** M50, for sockets and packets in depth.

---

<a id="m88"></a>
# M88 — The Road In · IP, NAT, DNS, TLS & a guarded door · (S)

> **Story.** As someone inviting a few friends, I want them to open a normal web address and reach my server at home, so that they need no special software and strangers get stopped at the door.
>
> **MVP.** A temporary address that asks for an approved email, then shows the Shelf running on your machine.
>
> **Acceptance criteria.**
> - An invited friend opens it from a different network, such as a phone on mobile data.
> - An address that isn't on the list never reaches the Shelf. Your app's own log proves it.
> - Your router has no forwarded ports.
> - You can draw the path of one request and name who can read it at each step.

## Ground Floor — Following one request home

*Read this before the Briefing. It assumes M87's running app. It does not assume you know networking. Nothing here changes your router.*

### GF.1 — The picture first

```
friend's phone ─▶ DNS: "what's the address for this name?"
       │
       ▼
   the internet ─▶ your router's PUBLIC address
                          │   the router translates (NAT)
                          ▼
                   your Mac's PRIVATE address
                          │
                          ▼
                        port ─▶ the Shelf
```

### GF.2 — You have two addresses

**Look up:** public and private IP addresses, and NAT.

**Do:** find your Mac's address on your Wi-Fi, then the address a "what is my IP" site shows. Why are they different?

### GF.3 — Ask for a name yourself

**Look up:** `dig` and `curl -v`.

**Do:** run both on a site you like. In the `curl` output, mark where the name was found, where the connection opened, and where encryption started.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Open the Shelf from your phone, on your Wi-Fi.** Run it on the Mac itself for this, because a virtual machine is usually hidden behind your Mac. Now switch the phone to mobile data. What changed? That's the first research target.
2. **Look at your router's page for its public address.** Is it the one the website showed? If not, your provider may be sharing addresses between customers. That matters in M89.
3. **Search for a domain you know on [crt.sh](https://crt.sh).** Did you expect all those names to be public? That's the third research target.

### GF.5 — Hand-off: what's yours in M88

| Ground Floor left this… | M88 asks you to… |
|---|---|
| An app only your Wi-Fi can reach | One a friend can reach from anywhere |
| No question asked at the door | An approved list, checked before your app |
| Encryption you saw in someone else's site | A sentence on where yours starts and ends |

### GF.6 — Check yourself before moving on

- Why can't a friend type `192.168.…` and reach you?
- Which step turns a name into a number?

## Briefing

There are three common ways in:

| Way in | Who can knock | The catch |
|---|---|---|
| Forward a port on the router | Everyone, including every bot | Your app faces the internet directly |
| A tunnel to a company's edge, plus a sign-in | Everyone, but the sign-in answers first | That company can read the traffic |
| A private network ([M89](#m89)) | Only devices you added | Each person has to install something |

This module uses the second, with Cloudflare Tunnel as the example. A small program on your machine dials *out*, so your router has nothing to open.

Assume that anything public will be found. In [one 24-hour experiment](#one-server-24-hours), the first sign-in attempt came 74 seconds after boot. Being hit by scanners doesn't mean anyone picked you.

## The trap

1. **Thinking the tunnel is the lock.** A tunnel only makes a path. Without a sign-in rule, it's a public website.
2. **Opening the path before the lock exists.** With a named tunnel, [create the Access rule first](https://developers.cloudflare.com/cloudflare-one/setup/secure-private-apps/private-web-app/), then publish the route.
3. **Counting on a secret address.** Names leak through links, screenshots and public certificate records.
4. **Putting it online half-finished.** If the first visitor gets to create the admin account, a bot may be that visitor. Finish setup before the address exists.
5. **Relying on NAT as your firewall.** IPv6 devices often have public addresses, so the router's firewall is what protects them. Check that it's on.

## The feature

- A temporary tunnel with a list of approved emails.
- The Shelf listening only where the tunnel needs it.
- The Shelf's own permission check, still working behind the door.
- A one-page drawing of the path.

## Decision map

1. **How does the first friend get in?** A temporary tunnel · a named tunnel on your own domain.
   *Forcing:* the temporary one gets a new address each time. What does a browser do with a local-first app's saved data when the address changes?
2. **Does your app trust the door?** Accept anyone who arrives · check the door's signed proof yourself.
   *Forcing:* could anything reach the app without passing the door?
3. **Who may read the traffic in the middle?**
   *Forcing:* name one kind of content you would never send through it.

## Research targets

- **What does my router do with a connection it didn't expect? — 25 min.**
  Start with MDN's [How does the Internet work?](https://developer.mozilla.org/en-US/docs/Learn_web_development/Howto/Web_mechanics/How_does_the_Internet_work), then look up *NAT*, *port forwarding* and *CGNAT*.
  **Done when:** you can explain why your Mac can call out but strangers can't call in.
- **What do DNS and TLS each promise? — 25 min.**
  Read MDN's [How the web works](https://developer.mozilla.org/en-US/docs/Learn_web_development/Getting_started/Web_standards/How_the_web_works), then look up what a TLS certificate proves.
  **Done when:** you can say what the padlock guarantees, and one thing it doesn't.
- **How do strangers find a server nobody announced? — 25 min.**
  Read [One server, 24 hours](#one-server-24-hours) first, then look up *internet-wide scanning* and [certificate transparency logs](https://certificate.transparency.dev/logs/).
  **Done when:** you can name two ways, and say which of the three questions (discoverable, reachable, authorized) each one answers.
- **What does a tunnel protect, and who can see inside? — 25 min.**
  Read Cloudflare's [tunnel fundamentals](https://developers.cloudflare.com/tunnel/concepts/) and [quick tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).
  **Done when:** you can mark on your drawing where encryption stops and starts again.

## Out of scope

Running your own DNS or mail server, a VPS, livestreaming, attack traffic beyond reading your own logs. → parking lot.

## Measure ritual

Leave the guarded address up for one hour, and visit it from three places.

| Visitor | Reaches the sign-in? | Reaches the Shelf? | In the Shelf's log? |
|---|---|---|---|
| Invited, on mobile data | | | |
| Not on the list | | | |
| Someone on your Wi-Fi, going straight to the port | | | |

**Enough for now:** the second and third rows never reach the Shelf. Stop the tunnel, write the date, and stop.

## Hint ladder

<details><summary>The tunnel is up, but the page shows an error</summary>

**Orient:** which half failed: friend to company, or company to your app?

**Approach:** first open the app from the same machine the tunnel program runs on, at exactly the address you gave it.

</details>

<details><summary>Everything loads except live updates</summary>

**Orient:** how does your app deliver live updates?

**Approach:** compare that with the list of what quick tunnels don't support.

</details>

## The slow walk

1. Draw the path from memory, then correct it.
2. Open the app from your phone on Wi-Fi, then make it listen only locally again.
3. Start a temporary tunnel with your own email as the only approved one.
4. Open it on mobile data. **Check:** you're asked for a code.
5. Try an email that isn't on the list. **Check:** the Shelf's log stays silent.
6. Invite one friend, watch the log together, and shut it down.

## Prove it — the three rooms

- **Interview:** a friend types your address and presses enter. What happens, in order?
- **Design review:** someone says "it's encrypted, so nobody can read it". Correct them using your drawing.
- **Meetup:** "My friend used an app running on my laptop, and my router never opened a port."

**Reach-backs:** M50, for building a small network yourself · M58, for who can see one.

---

<a id="m89"></a>
# M89 — The Private Tunnel · WireGuard by hand · (M)

> **Story.** As someone who can't send everything through a company, I want my machines and a few trusted people to share a private network, so that the app isn't on the public internet at all.
>
> **MVP.** Two virtual machines joined by a WireGuard tunnel you configured by hand. The Shelf answers on the tunnel address and nowhere else.
>
> **Acceptance criteria.**
> - The Shelf opens through the tunnel, and is refused on the ordinary address.
> - The connected device can reach the Shelf's port, and no other port on the server.
> - Each private key was made on its own machine, and never left it.
> - You remove a device, and it loses access within a minute.

## Ground Floor — Two machines, two key pairs

*Read this before the Briefing. It assumes M87's server and M88's idea of public and private addresses. It does not assume you've used a VPN. Two throwaway virtual machines are enough.*

### GF.1 — The picture first

```
  "home"                                       "friend"
  ordinary address: A                          ordinary address: B
  ┌────────────────┐    encrypted UDP     ┌────────────────┐
  │ wg0  10.8.0.1  │◀════════════════════▶│ wg0  10.8.0.2  │
  │ my private key │                      │ my private key │
  │ friend's       │                      │ home's         │
  │   PUBLIC key   │                      │   PUBLIC key   │
  └────────────────┘                      └────────────────┘
```

WireGuard adds a pretend network card, `wg0`. Whatever goes in one end is encrypted and comes out of the other.

### GF.2 — A key is an identity

**Look up:** public and private key pairs; `wg genkey` and `wg pubkey`.

**Do:** make one pair on each machine. Copy only the public halves across.

### GF.3 — Read a config before writing one

**Look up:** the `[Interface]` and `[Peer]` parts of a WireGuard config, and `wg-quick`.

**Do:** take the example from the quick start and write what each line means beside it, in your own words.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Bring up both ends, then run `wg show` before sending anything.** Is there a handshake yet? Now ping. That's the first hint.
2. **Put the wrong public key on one side.** What error do you get? The silence is deliberate. That's the first research target.
3. **From "friend", try the server's SSH port through the tunnel.** Did you mean to allow that? That's M89's second trap.

### GF.5 — Hand-off: what's yours in M89

| Ground Floor left this… | M89 asks you to… |
|---|---|
| A ping that works | An app that answers only there |
| A friend who can reach every port | A firewall rule on `wg0` |
| A device you added | A practised way to remove it |

### GF.6 — Check yourself before moving on

- Which key do you give away, and which never moves?
- What does WireGuard do when a packet comes from someone it doesn't know?

## Briefing

WireGuard has no usernames, no sign-in page and no central server. There are only peers, and each peer is a public key plus the addresses it may use.

The part worth slowing down for is `AllowedIPs`. It does two jobs: when sending, it chooses which peer gets the packet; when receiving, it decides which addresses that peer may claim.

What WireGuard doesn't do is help the machines find each other. **At least one side needs an address and a UDP port the other can reach.** Inside your lab that's free. From a friend's house it's the hard part, and it's the job Tailscale adds on top of WireGuard.

A tunnel answers "reachable". The Shelf still has to answer "authorized".

## The trap

1. **Making everyone's keys yourself and sending them out.** Now you, and every chat app you used, hold their identity.
2. **Treating the tunnel as trusted.** A friend's infected laptop is inside it too. Allow only the port they need.
3. **Copying `AllowedIPs = 0.0.0.0/0`.** On your friend's side, that sends *all* their internet traffic through your house.

## The feature

- A hand-written config on each side, with a comment on every line.
- The Shelf listening only on the tunnel address.
- Firewall rules for `wg0` that allow one port.
- A list of peers: name, public key, date added.

## Decision map

1. **How do the two sides find each other outside the lab?** Forward one UDP port at home · a small rented server in the middle · Tailscale · Headscale.
   *Forcing:* does your provider share your public address (GF.4 in M88)? That rules one out.
2. **Who has to be trusted?** For each option above, write who learns which devices exist and when they connect.
3. **Who gets a tunnel, and who gets the web door?**
   *Forcing:* your least technical friend, and your most sensitive collection.

## Research targets

- **What do WireGuard's keys and `AllowedIPs` do? — 45 min (deep).**
  Read the conceptual overview at [wireguard.com](https://www.wireguard.com/), then the [quick start](https://www.wireguard.com/quickstart/). Ubuntu's [introduction](https://documentation.ubuntu.com/server/explanation/intro-to/wireguard-vpn/index.html) is a second explanation if the first doesn't land.
  **Done when:** you can explain your own config line by line, without notes.
- **How do two machines behind home routers find each other? — 25 min.**
  Read the first half of Tailscale's [How NAT traversal works](https://tailscale.com/blog/how-nat-traversal-works). Stop when the timer does; it's long.
  **Done when:** you can say why both sides send first, and what `PersistentKeepalive` is for.

## Out of scope

Writing cryptography, hiding your browsing, mesh networks, routing a whole home network. → parking lot.

## Measure ritual

From "friend", try each of these with the tunnel up, then with it down.

| Try to reach | Tunnel up | Tunnel down |
|---|---|---|
| The Shelf, tunnel address | should work | |
| The Shelf, ordinary address | | |
| SSH, tunnel address | | |

Then remove the peer. **Number:** seconds until the Shelf stops answering.

**Enough for now:** only the first cell works, and the removal works. Write the date and stop.

## Hint ladder

<details><summary>There's no handshake</summary>

**Orient:** WireGuard doesn't report errors to strangers, so no reply is all you'll see.

**Approach:** send some traffic first, because nothing happens until you do. Then check, in order: the endpoint address, the UDP port in the firewall, and each public key against the machine it came from.

</details>

<details><summary>There's a handshake, but nothing loads</summary>

**Orient:** the keys are right, so the problem is in the addresses or above them.

**Approach:** ping the tunnel address first. If that fails, compare `AllowedIPs` on both sides. If it works, ask M87's question: which address is the app listening on?

**Near-spoiler (after two attempts):** on each side, `AllowedIPs` should hold the *other* side's tunnel address. The app must listen on `10.8.0.1`, not on `127.0.0.1`.

</details>

## The slow walk

1. Make two machines and one key pair on each.
2. Write the smallest config on both sides. **Check:** ping across.
3. Move the Shelf onto the tunnel address. **Check:** the ordinary address refuses.
4. Limit `wg0` to one port. **Check:** SSH from "friend" fails.
5. Remove the peer, then add it back.
6. Reboot both. **Check:** everything returns by itself, in the right order.
7. Install Tailscale on two real devices. Write down what it did that you did by hand.

## Prove it — the three rooms

- **Interview:** explain `AllowedIPs`, once for sending and once for receiving.
- **Design review:** someone says "it's on the VPN, so it doesn't need permissions". Answer with M87's check.
- **Meetup:** "I built the tunnel by hand first, so I know what Tailscale is doing for me."

**Reach-back:** M48, for another way of joining a network by key.

---

<a id="m90"></a>
# M90 — The Box You Look After · hardware, separate networks, backups & duty · (M)

> **Story.** As someone responsible for other people's notes and reading, I want the server on its own machine and network, with copies I know I can restore, so that my mistakes and bad luck don't become theirs.
>
> **MVP.** A drawn network with rules between its parts, a backup you've restored onto an empty machine, and one page that tells people what you can and can't promise.
>
> **Acceptance criteria.**
> - Your map shows every device and which parts may start a connection to which.
> - A device on the guest network can't open your Mac, your router's settings page, or anything else at home.
> - You restored the Shelf onto a fresh machine and timed it.
> - The server can add backups, but can't delete old ones.
> - Someone can take their notes, leave, and be deleted.

## Ground Floor — What each box does

*Read this before the Briefing. It assumes M87–M89. It does not assume you own any networking equipment, and you don't need to buy any for this module.*

### GF.1 — The picture first

```
 internet
    │
 [ modem ]            turns the provider's signal into a network
    │
 [ router + firewall ]   joins networks, and decides what may cross
    │
 [ switch ]           more sockets for wired devices
    ├───────────────┬────────────────────┐
 HOME            LIBRARY              GUEST
 Mac, phone      the server           visitors' phones
                    │                 [ Wi-Fi access point ]
                 [ backup ]  ← kept somewhere else
```

The box from your internet provider is often the modem, router, switch and access point in one.

### GF.2 — Map what you have

**Do:** list every device on your Wi-Fi from your router's page. Mark each one *mine*, *someone else's* or *don't know*.

### GF.3 — One backup, one restore

**Look up:** `restic`, and its `backup`, `restore` and `check` commands.

**Do:** back up a folder with three files, delete one, and bring it back.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Join your router's guest network and try to open your router's settings page.** Could you? That's the second research target.
2. **From your server, could a program delete the backup you just made?** That's M90's first trap.
3. **Write down everything your server knows about one user.** Did they agree to all of it? That's the third decision.

### GF.5 — Hand-off: what's yours in M90

| Ground Floor left this… | M90 asks you to… |
|---|---|
| A list of devices | A map with rules |
| Three files brought back | The whole Shelf, on an empty machine |
| A list of what you know about someone | A shorter list, and a page that says so |

### GF.6 — Check yourself before moving on

- Which box decides whether two networks can talk?
- Where is your backup if the building floods?

## Briefing

**Hardware comes last because by now you know what you need it for.** Buy in this order, and only when the reason is true:

| Buy | When | What to look for |
|---|---|---|
| Nothing | You're still learning | The Mac you have |
| A backup drive | Before anyone else's real data | A second copy also lives somewhere else |
| A used mini PC | People need it while your Mac is asleep or away | Low power use, 16 GB memory, wired network |
| A router that supports separate networks | Your own router can't keep the parts apart | VLAN support, or enough physical ports |
| A small battery backup (UPS) | Power cuts have cost you something | Enough time to shut down cleanly |

Separating networks is about direction. The question isn't "are they connected?" but "who may start a conversation with whom?" Your Mac may open the server. The server has no reason to open your Mac.

The best protection for people's data is not having it. Reading history, drafts and private notes can stay on their own devices.

## The trap

1. **A backup the server can erase.** Whoever breaks into the server gets the backups too.
2. **A backup nobody has restored.** Until you've done it, it's a hope.
3. **Watching people in order to protect them.** Detailed logs of who read what are exactly what an attacker, or a court, would ask for.
4. **Buying as a way of feeling safer.** A new firewall that nobody has configured protects nothing.

## The feature

- A map: three networks, with allowed directions drawn as arrows.
- Encrypted backups in two places, one of them append-only, with the key kept off the server.
- An export button and a real delete.
- A one-page promise in plain words: what you store, what you can see, how long logs stay, how to leave, and what happens if you stop.

## Decision map

1. **How separate is separate?** Your router's guest network · VLANs on a better router · two physical networks.
   *Forcing:* what's the least you need before the *first* person joins?
2. **How much can you lose?** An hour of work · a day · a week.
   *Forcing:* your answer sets how often backups run.
3. **What do you refuse to store?**
   *Forcing:* for each thing on your GF.4 list, what breaks if it goes?
4. **Who takes over if you can't?** Name a person, and what they'd need.

## Research targets

- **What am I protecting, and from whom? — 25 min.**
  Work through EFF's [Your Security Plan](https://ssd.eff.org/module/your-security-plan) for your library, not for yourself.
  **Done when:** you have three likely problems, one plan for each, and one unlikely problem you've chosen to accept.
- **How do I keep one network out of another? — 25 min.**
  Read OPNsense's [guest network guide](https://docs.opnsense.org/manual/how-tos/guestnet.html) for the idea, even if you never use it.
  **Done when:** you can explain why it needs a rule for the firewall itself, as well as one for your home network.
- **What makes a backup survive a break-in? — 25 min.**
  Read restic's [restore page](https://restic.readthedocs.io/en/latest/050_restore.html), then the append-only part of [rest-server](https://github.com/restic/rest-server).
  **Done when:** you can say who is able to delete old backups, and why it isn't the server.

## Out of scope

Rack equipment, clusters, defending against electromagnetic or heat attacks, an AI that watches the network, federation between libraries. → parking lot.

## Measure ritual

Pretend the server was stolen. Start with an empty machine, your notes and the backup.

**Numbers:** minutes until the Shelf is back, notes missing (compare with your answer to decision 2), and times you needed something that was only on the "stolen" server (must be **0**).

**Enough for now:** it came back, and the last number is zero. Write the date, and put the next drill in your calendar three months away. Until then, it's done.

## Hint ladder

<details><summary>The restore worked, but the app won't start</summary>

**Orient:** what does the app need besides its data?

**Approach:** list what you made by hand in M87: the user, the service, the folder permissions, the secrets. Which of those were in neither the backup nor your notes?

</details>

<details><summary>I can't tell whether my networks are really separate</summary>

**Orient:** a setting called "isolation" is a claim. A failed connection is evidence.

**Approach:** stand in each network in turn and try to open one thing in each of the others. Fill in a small grid of from and to.

</details>

## The slow walk

1. Draw the map you have today.
2. Draw the one you want. Mark the smallest change that helps.
3. Make that change. **Check:** the from-and-to grid.
4. Back up the Shelf, database included. **Check:** find out how to copy your database safely while it's in use.
5. Make one copy append-only. **Check:** try to delete an old backup from the server.
6. Restore onto an empty machine and time it.
7. Write the one-page promise, and ask a friend to read it back to you.

## Prove it — the three rooms

- **Interview:** your server is stolen tonight. What do you do, in what order, and whom do you tell?
- **Design review:** someone wants to log every page each reader opens, "for security". Offer them something smaller.
- **Meetup:** "I erased the server on purpose, and had it back before dinner."

**Reach-back:** M70 in Volume VI, for deletes that stay deleted.

---

<a id="one-server-24-hours"></a>
# One server, 24 hours

A real example to read beside M87 and M88. It comes from your saved video, [I Put a Server Online. It Got Attacked in 74 Seconds](https://www.youtube.com/watch?v=z6wgq8uUwV8) (StackMonsters, November 2026). They put a new Ubuntu server on AWS, opened every port, left its firewall off, told nobody, and watched.

| What happened | The number |
|---|---|
| First failed sign-in after boot | 74 seconds |
| Sign-in attempts in a day | More than 9,000, about 3,000 of them as `root` |
| Addresses trying made-up usernames | 127 |
| First request for a brand-new domain, after its certificate was issued | 12 seconds |
| **Attackers who got in** | **0** |

The last row matters most. The server accepted only SSH keys and ran almost nothing, so there was very little to break into.

### What the bots asked for, and what answers it

| They tried | They were hoping for | Your answer |
|---|---|---|
| `admin`, `postgres`, `root` over SSH | A weak password | Keys only (M87) |
| Ports for Redis, the Docker API, Remote Desktop, Telnet | A service with no password | Listen only locally, refuse the rest (M87) |
| `/.env` and `/.git/config` | Your passwords and cloud keys | Keep them out of the served folder (M87) |
| `/wp-login.php` on a server with no PHP | Anything at all. They try every path everywhere | Nothing. A `404` is fine |
| Known bugs, some from years ago | Someone who never updated | Automatic updates (M87) |
| The new domain, seconds after its certificate | An unfinished setup page | Finish setup first (M88) |

### Read it like a log, not like a threat

Thousands of failed attempts are normal background noise. **Count the ones that succeeded.** The video does that in two places, and so can you:

- **SSH:** look for `Accepted` in the SSH log. Is every line you?
- **Web server:** look for requests answered with `200`. Did any return something you didn't mean to publish? Check the older, rotated log files as well.

**Do:** in your lab machine, find one accepted and one refused sign-in. That's enough practice. You don't need to repeat their experiment with an open server.

**How your setup differs.** Their server had a public address. With M88's tunnel your router has no open port, so scans of your home address find nothing of the Shelf's. The web address is still public, and the sign-in in front of it is what stops people. With M89's tunnel there's no public web page at all.

One tool they suggest is `fail2ban`, which blocks an address after repeated failures. It's useful for a public SSH port. You don't have one, so it goes in the parking lot.

---

<a id="from-the-two-chats"></a>
# From your two chats to this guide

This guide grew out of two saved chats, *Remote OSL Setup* and *Airgapped Security Risks*, and the video both of them lean on ([One server, 24 hours](#one-server-24-hours)). Most of their advice holds up. These are the points to adjust or add.

| The chats say | Keep in mind |
|---|---|
| Start with Cloudflare Tunnel and an email list | Good for a first test. Quick tunnels don't carry server-sent events, so your `hubd` updates need a named tunnel |
| Use an email allowlist | In Access, put the approved emails under *Include* and the one-time PIN under *Require*. With the PIN under *Include*, [anyone with an email address matches](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/common-policies/) |
| No port forwarding, and consider WireGuard | Plain WireGuard needs one reachable UDP port somewhere. That's decision 1 in M89 |
| 10 Mbps upload suits a "modest livestream", and stream at about 10 Mbps | Those two don't fit together. The stream alone would fill the connection, so lower the stream or have clearly more upload |
| Five network security tools and a local AI | The second chat ranks the AI eighth out of nine for a reason. Everything in this volume comes first |
| Air-gap attacks through heat or radio | Real research, and last on that same list. Parked |

**Where streaming fits.** A public stream leaves your Mac through OBS and goes to a video site. Viewers never touch your server, so it's a separate project you can start at any time. Just show a view with no private notes in it.

---

<a id="source-shelf-volume-x"></a>
# What's current, December 2026

Look here when a tutorial and your screen disagree.

| Topic | Where it stands |
|---|---|
| Quick tunnels with an email list | `--allowed-mail` was added to `cloudflared` in October 2026. Up to 200 requests at once, a new address every time, no server-sent events. [Details](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) |
| Checking the door's signed proof | Verify the `Cf-Access-Jwt-Assertion` header, including who it was issued for, or let `cloudflared` do it. [Guide](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) |
| Let's Encrypt certificates | The default lifetime is planned to drop to 64 days in February 2027, and 45 days in February 2028. Renewal has to be automatic. [Plan](https://letsencrypt.org/2025/12/02/from-90-to-45) |
| Docker and `ufw` | Published ports still go around `ufw`. Publish to `127.0.0.1`, or don't publish. [Details](https://docs.docker.com/engine/network/packet-filtering-firewalls/) |
| Multipass on a Mac | Needs macOS 14 or later. [Install](https://canonical.com/multipass/docs/latest/how-to-guides/install-multipass/) |

---

<a id="closing-test-volume-x"></a>
# The invitation drill

This is the whole volume in one sitting. Run it before the first real person joins, and again after a big change.

1. Reboot the server. **The app returns by itself.**
2. An invited friend opens it from another network. **It works.**
3. Someone uninvited tries. **They never reach the app.**
4. Your friend asks for a private note that isn't theirs. **The app refuses.**
5. Remove your friend. **They're out within a minute**, or you can say exactly how long their session lasts.
6. Erase the server and restore it. **Every note is back.**
7. Your friend asks for their notes, and to be deleted. **You can do both.**

Then answer these without notes:

- Which step tested *discoverable*, which *reachable*, and which *authorized*? One of the three was never tested. Why is that all right?
- Who, besides you and your friend, could have read the traffic in step 2?
- After step 7, where might a copy of their notes still exist?

If the drill passes and you can answer those, you're ready to do the same with OSL, starting with five people.
