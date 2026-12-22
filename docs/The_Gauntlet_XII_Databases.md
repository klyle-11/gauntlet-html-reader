# The Gauntlet XII — Databases, Plain and Simple

## A short research guide in four modules: make one, trust it, reach it from five languages, and know the other kinds

This volume continues the numbering from *The Gauntlet XI*. It has one goal:

> **Someone asks "do you know databases? SQL? NoSQL?" You say yes, explain it in plain words, and show them one you built.**

**You do all implementation yourself.** This file gives you the questions, the order, the choices and the proof.

### The whole thing on one page

```
 M97  make one           M98  trust it          M99  reach it            M100  the other kinds
 ─────────────           ─────────────          ─────────────            ─────────────────────
 tables, rows,           two people at once,    JavaScript · React       document · key-value
 create, read,           all-or-nothing,        Python · Java · C++      graph · search · …
 update, delete          speed                                           and how to choose
      │                       │                       │                         │
   SQLite ──────────────▶ PostgreSQL ───────────▶ same database ──────▶ same data, MongoDB
   (one file)             (a server)              five doors             (documents)
```

| Module | The question it answers | What you have at the end |
|---|---|---|
| [M97](#m97) (S) | What is a database, and how do I use one? | Three tables, and SQL you can read aloud |
| [M98](#m98) (S) | Why trust it more than a file? | Proof, by experiment, of what ACID means |
| [M99](#m99) (M) | How does my program talk to it? | The same small program in four languages, and a React page |
| [M100](#m100) (S) | When is it *not* SQL? | The same data as documents, and a way to choose |

### What you build

**The Lending Desk**, for a small library: **books**, **members** and **loans**. Three tables, used in all four modules. Keep it that small. If you want it to have more features, that's a parking-lot line.

### Words, in plain language

Come back to this table whenever a word gets in the way.

| Word | What it means |
|---|---|
| Database | Organised data that a program looks after for you |
| Table, row, column | A kind of thing, one of that thing, one fact about it |
| Primary key | The column that says exactly *which* row |
| Foreign key | A column that points at a row in another table |
| Schema | The agreed shape: which tables, columns and rules exist |
| Query | A question or instruction you send to the database |
| SQL | The language most of those questions are written in |
| CRUD | Create, read, update, delete: the four things you do to data |
| Transaction | Several steps that all happen, or none do |
| Index | A sorted shortcut that makes finding things fast |
| Driver | The library that lets your language talk to a database |

### How to work through it

- **One sitting is one research box, or one step of a slow walk.** Then stop.
- **Say the query in English before you type it.** "Give me the titles that are out right now." If you can't say it, you can't write it yet.
- **When the timer ends, write one sentence that answers the question.** Anything else gets one line in the parking lot.
- In M99, **do two languages first**. The others are the same steps again, on another day.

### Research plan at a glance

Twelve boxes, five hours and twenty minutes of reading in total.

| Module | Question | Minutes |
|---|---|---|
| M97 | How do I ask for exactly the rows I want? | 45 (deep) |
| M97 | How do I decide what gets its own table? | 25 |
| M97 | What rules can the database enforce for me? | 25 |
| M98 | What does each letter of ACID promise? | 25 |
| M98 | What can go wrong when two people act at once? | 25 |
| M98 | How does an index make a search fast? | 25 |
| M99 | What does a driver do, and what's in a connection string? | 25 |
| M99 | How do I pass someone's text in safely? | 25 |
| M99 | Why does every server use a connection pool? | 25 |
| M100 | What kinds of database are there, and what is each for? | 25 |
| M100 | How do I shape data as documents? | 25 |
| M100 | How do I choose, out loud? | 25 |

---

<a id="m97"></a>
# M97 — One Table You Can Explain · SQL, CRUD, keys & joins · (S)

> **Story.** As someone who has used databases without feeling sure of them, I want to make a small one by hand, so that I can explain every part of it.
>
> **MVP.** Books, members and loans in one SQLite file, made and used by typing SQL yourself.
>
> **Acceptance criteria.**
> - You can create, read, update and delete in all three tables without looking up the basic form.
> - One query answers "who has which book right now?"
> - The database itself refuses a loan for a book that doesn't exist.
> - One script rebuilds the whole database from nothing.

## Ground Floor — A spreadsheet with rules

*Read this before the Briefing. It assumes nothing about databases. SQLite is a good first one, because the whole database is a single file and there's no server to run.*

### GF.1 — The picture first

```
 books                     loans                         members
 ┌────┬───────────────┐    ┌────┬─────────┬───────────┐  ┌────┬───────┐
 │ id │ title         │    │ id │ book_id │ member_id │  │ id │ name  │
 ├────┼───────────────┤    ├────┼─────────┼───────────┤  ├────┼───────┤
 │ 1  │ Kindred       │◀───┼─ 1 │    1    │     2 ────┼─▶│ 2  │ Amara │
 │ 2  │ Beloved       │    └────┴─────────┴───────────┘  └────┴───────┘
 └────┴───────────────┘      a loan points at one book and one member
```

### GF.2 — Four sentences

| You want to… | SQL starts with |
|---|---|
| Create | `INSERT INTO` |
| Read | `SELECT` |
| Update | `UPDATE` |
| Delete | `DELETE FROM` |

**Do:** open `sqlite3 lending.db`, make a `books` table with an `id` and a `title`, and use each of the four once.

### GF.3 — Filter, sort, count

**Look up:** `WHERE`, `ORDER BY`, `LIMIT` and `COUNT(*)`.

**Do:** add ten books, then ask three questions about them. Say each one in English first.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Type an `UPDATE` with no `WHERE`.** What happened to the other rows? That's M97's first trap.
2. **Put the word `hello` in a column you declared as `INTEGER`.** Did SQLite mind? That's the third research target.
3. **Make a loan for book 99, which doesn't exist.** Did it let you? Now look up `PRAGMA foreign_keys`. That's the second trap.
4. **Ask `SELECT NULL = NULL;`.** What came back? That's the first hint.

### GF.5 — Hand-off: what's yours in M97

| Ground Floor left this… | M97 asks you to… |
|---|---|
| One table | Three that point at each other |
| Rules that are only suggestions | Rules the database enforces |
| Things you typed once | A script that rebuilds everything |

### GF.6 — Check yourself before moving on

- What's the difference between a primary key and a foreign key?
- Which of the four sentences are dangerous without `WHERE`?

## Briefing

A relational database is built on one idea: **write each fact down once, in one place, and point to it.**

If Amara's name is written on every loan, then changing it means finding every copy. If it's written once in `members` and the loans point to it, you change one row. Splitting data up like this is called *normalizing*. Putting it back together for a question is a *join*.

SQL is also different from the languages you know in one way. You describe **what** you want, and the database works out **how** to get it.

## The trap

1. **`UPDATE` or `DELETE` without `WHERE`.** It changes every row, instantly, with no "are you sure?" Write the `SELECT` first, check the rows, then change the first word.
2. **Thinking the pointer is checked.** SQLite doesn't enforce foreign keys unless each connection asks it to. PostgreSQL always does.
3. **Several facts in one box.** A column holding `"fiction, poetry, 1979"` can't be searched, counted or fixed properly.

## The feature

- `schema.sql`, which makes the three tables with their rules, and `seed.sql`, which fills them.
- `questions.sql`: ten questions in English, each followed by its query. At least three need a join, and at least two need `GROUP BY`.

## Decision map

1. **What identifies a book?** A number the database gives out · its ISBN.
   *Forcing:* the library owns two copies of the same book.
2. **How do you know a book is out?** A `status` column on the book · a loan with no return date.
   *Forcing:* which version can end up disagreeing with itself?
3. **What happens to loans when a member is deleted?** Refuse · delete them too · keep them without a name.

## Research targets

- **How do I ask for exactly the rows I want? — 45 min (deep).**
  Do the first lessons of [SQLBolt](https://sqlbolt.com), up to joins. It runs in your browser.
  **Done when:** you can write a join without copying one, and say what `LEFT JOIN` keeps that `JOIN` drops.
- **How do I decide what gets its own table? — 25 min.**
  Look up *one-to-many*, *many-to-many* and *third normal form explained simply*.
  **Done when:** you can say why loans are a table of their own.
- **What rules can the database enforce for me? — 25 min.**
  Look up `NOT NULL`, `UNIQUE`, `CHECK` and foreign keys, then skim SQLite's own [list of quirks](https://www.sqlite.org/quirks.html).
  **Done when:** you have one of each rule in your schema, and have watched each refuse something.

## Out of scope

Stored procedures, triggers, database administration, ORMs. → parking lot.

## Measure ritual

Delete `lending.db` and run your two scripts.

**Numbers:** bad rows you can still get in out of five tries (must be **0**), and how many of your ten questions you can answer from an empty file, without peeking.

**Enough for now:** no bad rows, and at least seven of ten. Write the date and stop.

## Hint ladder

<details><summary>My "books that aren't out" query finds nothing</summary>

**Orient:** some of the values you're comparing are `NULL`, which means "unknown".

**Approach:** is "unknown" equal to "unknown"? You saw the answer in GF.4. Look up `IS NULL`.

</details>

<details><summary>My join returns far too many rows</summary>

**Orient:** without a rule for matching, every row pairs with every other row.

**Approach:** read your `ON` out loud. Which column points at which?

</details>

## The slow walk

1. Draw the three tables on paper, with arrows.
2. Write the schema. **Check:** each rule refuses something.
3. Seed ten books, four members and eight loans, two of them not returned.
4. Write the four CRUD sentences for each table.
5. Write the ten questions in English, then in SQL.
6. Rebuild from nothing.

## Prove it — the three rooms

- **Interview:** explain a join to someone who has only used spreadsheets.
- **Design review:** someone adds `borrower_name` to `books`. Say what goes wrong in six months.
- **Meetup:** "My whole database is two text files and a five-line script."

---

<a id="m98"></a>
# M98 — All or Nothing · transactions, ACID & indexes · (S)

> **Story.** As someone lending the last copy of a book, I want the desk to stay correct when two people ask at the same moment or the power goes out, so that I can trust what it says.
>
> **MVP.** The Lending Desk on PostgreSQL, where you've caused two real problems on purpose and then fixed them.
>
> **Acceptance criteria.**
> - Lending a book takes several steps, and you can prove that they all happen or none do.
> - Two people ask for the last copy at once: exactly one gets it.
> - Committed work is still there after you kill the database.
> - You made one slow search fast, and have the two numbers.

## Ground Floor — Two terminals

*Read this before the Briefing. It assumes M97. You'll need PostgreSQL. On a Mac, [Postgres.app](https://postgresapp.com/) is the simplest way. SQLite would hide some of what you're here to see.*

### GF.1 — The picture first

```
BEGIN ─▶ take one copy off the shelf ─▶ write the loan ─▶ COMMIT   both happened
                       │
                       └─ anything goes wrong ─────────▶ ROLLBACK   neither did
```

### GF.2 — Move in

**Do:** run your M97 schema in PostgreSQL. Fix what it complains about, and write down each difference. Add a `copies` number to `books`.

### GF.3 — Be two people

**Look up:** `BEGIN`, `COMMIT` and `ROLLBACK`.

**Do:** open two terminals, both connected. In one, begin a transaction and change a title, but don't commit. Look at that book from the other.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **What did the second terminal see before the commit, and after?** That's the letter I.
2. **In both terminals, begin, read that 5 copies are left, then set it to 4, and commit both.** Two books were lent. How many copies does it say? That's M98's first trap.
3. **Inside a transaction, cause an error, then try an ordinary `SELECT`.** What does PostgreSQL say? That's the second hint.

### GF.5 — Hand-off: what's yours in M98

| Ground Floor left this… | M98 asks you to… |
|---|---|
| A lost copy | A way of lending that can't lose one |
| Trust that commit means saved | A test where you pull the plug |
| Queries that feel fast | A table big enough to be slow |

### GF.6 — Check yourself before moving on

- If the power goes out before `COMMIT`, what's in the database afterwards?

## Briefing

ACID is four promises:

| Letter | The promise | At the Lending Desk |
|---|---|---|
| **A**tomic | All the steps, or none | Never a loan without a copy leaving the shelf |
| **C**onsistent | The rules hold before and after | Never fewer than zero copies |
| **I**solated | People working at once don't trip over each other | Two people, one last copy, one winner |
| **D**urable | Once it says committed, it stays | The power goes out, and the loan is still there |

The honest detail is in the I. Isolation comes in levels, and **the usual level doesn't protect you from everything.** You just lost a copy inside two perfectly good transactions.

## The trap

1. **Read, decide in your head, then write.** Between the reading and the writing, someone else can change the number. This is called a *lost update*.
2. **Believing a transaction fixes that by itself.** At PostgreSQL's default level, it doesn't.
3. **An index on everything.** Each one makes reading faster and writing slower.

## The feature

- One "lend a book" transaction, and one "return a book".
- A fix for the lost copy, and a note on why it works.
- A `CHECK` that refuses negative copies.
- A table with a few hundred thousand made-up rows, one slow search, and the index that fixes it.

## Decision map

1. **How do you stop the lost copy?** Let the database do the subtraction in one step · lock the row while you decide · use a stricter level and try again if refused.
   *Forcing:* which still works if there's a complicated decision between reading and writing?
2. **What deserves an index?**
   *Forcing:* look at your ten questions. Which column do the most of them search by?

## Research targets

- **What does each letter of ACID promise? — 25 min.**
  Read PostgreSQL's short [transactions tutorial](https://www.postgresql.org/docs/current/tutorial-transactions.html).
  **Done when:** you can explain each letter with a lending story, not a definition.
- **What can go wrong when two people act at once? — 25 min.**
  Read the Read Committed part of [Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html), and look up `SELECT … FOR UPDATE`.
  **Done when:** you can explain what happened in GF.4.
- **How does an index make a search fast? — 25 min.**
  Read the first chapter of [Use The Index, Luke](https://use-the-index-luke.com), and look up `EXPLAIN ANALYZE`.
  **Done when:** you can point at the words in the plan that changed after you added the index.

## Out of scope

Replication, sharding, tuning the server, backups (that's M90). → parking lot.

## Measure ritual

1. Run the last-copy race ten times. **Numbers:** winners each time (must be **1**), and copies below zero (must be **0**).
2. Commit a loan, then stop PostgreSQL abruptly and start it. **Number:** committed loans missing (must be **0**).
3. Time the slow search before and after the index.

**Enough for now:** the three numbers are right, and you've written the two timings down. Write the date and stop.

## Hint ladder

<details><summary>The second terminal just hangs</summary>

**Orient:** it isn't broken, it's waiting. For whom?

**Approach:** the first terminal changed the same row and hasn't finished. End that transaction and watch the second one.

</details>

<details><summary>"current transaction is aborted"</summary>

**Orient:** one step failed, so "all or nothing" has already become "nothing".

**Approach:** the only way forward is `ROLLBACK`. Then find the first error, not the last.

</details>

<details><summary>I added an index, but the search is still slow</summary>

**Orient:** did the database use it? `EXPLAIN` will tell you.

**Approach:** compare what you indexed with what you search for. Searching for `lower(title)` isn't searching for `title`.

</details>

## The slow walk

1. Move the schema across, and list the differences.
2. Lose a copy on purpose, and write down each step.
3. Fix it. **Check:** the same steps again.
4. Make lending one transaction. **Check:** break the second step, and look at the first.
5. Pull the plug. **Check:** what was committed.
6. Fill a big table, time a search, add an index, and time it again.

## Prove it — the three rooms

- **Interview:** "What's ACID?" Answer with the last copy of a book, in under a minute.
- **Design review:** someone's code reads the stock, subtracts one, and saves it. Show them the two-terminal test.
- **Meetup:** "I lost a book on purpose, inside a transaction, to see how it happens."

**Reach-back:** M10, for changing a schema that already has data in it.

---

<a id="m99"></a>
# M99 — Five Ways In · JavaScript, React, Python, Java & C++ · (M)

> **Story.** As someone who moves between languages, I want to reach the same database from each of them, so that a new language never makes databases feel new.
>
> **MVP.** One small command-line program, written in JavaScript and in Python, and a React page that shows the same books.
>
> **Acceptance criteria.**
> - Each program can add, list, change and delete a book, and lend one in a transaction.
> - A book called `Robert'); DROP TABLE loans;--` is saved as an ordinary, silly title.
> - The password isn't in your code or in Git.
> - The React page never sees the password, or any SQL.
> - Later, on another day: the same program in Java and in C++.

## Ground Floor — The same five steps

*Read this before the Briefing. It assumes M98's PostgreSQL database, and that you can write a small program in the language you're using.*

### GF.1 — The picture first

```
 JavaScript ─┐
 Python ─────┤  driver ──▶ connection ──▶ PostgreSQL
 Java ───────┤
 C++ ────────┘

 React ──▶ (in the browser) ──HTTP──▶ your server ──▶ driver ──▶ PostgreSQL
```

React is the odd one out, and it's a common interview question. **A browser never connects to the database.** Anything in the browser can be read by whoever is using it, passwords included.

### GF.2 — The five steps

In every language: **connect, send the question, send the values separately, read the rows, close.** Only the spelling changes.

### GF.3 — One connection

**Look up:** what a PostgreSQL connection string contains.

**Do:** in the language you know best, connect and run `SELECT 1`.

### GF.4 — Run it and observe

**Notice and leave alone:**

1. **Add a book in Python, don't commit, and end the program. Do the same in JavaScript.** Which book is there? That's M99's second trap.
2. **Build a query by gluing in a title that contains an apostrophe.** What happened? That's the first trap.
3. **Ask for `COUNT(*)` from JavaScript and check its type.** Is it a number? That's the first hint.

### GF.5 — Hand-off: what's yours in M99

| Ground Floor left this… | M99 asks you to… |
|---|---|
| `SELECT 1` | Full CRUD, and one transaction |
| A password you typed in | One that comes from outside the code |
| One connection | A pool, for the server behind React |

### GF.6 — Check yourself before moving on

- Name the five steps without looking.
- Why does React need a server in between?

## Briefing

Here's what actually differs. Use it as a map, and check each cell in the driver's documentation.

| Language | A common driver | Where values go | If you never say "commit" |
|---|---|---|---|
| JavaScript (Node) | [`pg`](https://node-postgres.com/features/queries) | `$1`, `$2` | Each statement saves itself |
| Python | [`psycopg`](https://www.psycopg.org/psycopg3/docs/basic/usage.html) | `%s` | **Nothing is saved.** A `with` block commits for you |
| Java | [JDBC](https://jdbc.postgresql.org/documentation/query/) | `?` | Each statement saves itself, until you turn that off |
| C++ | [`libpqxx`](https://github.com/jtv/libpqxx) | `$1`, `$2` | **Nothing is saved** with the usual `work` transaction |
| React | None. It calls your server | – | – |

Later you'll meet tools that write the SQL for you, called **ORMs**: Prisma or Drizzle in JavaScript, SQLAlchemy in Python, Hibernate in Java. They're useful, and they make much more sense once you know what they're writing.

## The trap

1. **Gluing people's text into SQL.** This is *SQL injection*. Send the values separately, always, even when you trust the person.
2. **Assuming every driver saves for you.** Half of them don't, and nothing complains.
3. **A transaction spread over a pool.** Each call may use a different connection, so your `BEGIN` and your `COMMIT` can land in different places. Take one connection, do everything on it, then give it back.
4. **Opening a connection for every request.** Opening is slow, and the database only allows so many.

## The feature

- One command-line program, the same in each language: `add`, `list`, `rename`, `remove`, `lend`.
- A tiny server with four routes, one for each CRUD action, and a React page that uses them.
- Connection details from the environment, and an example file with no real password in it.

## Decision map

1. **Which two languages first?** One you know well, one you want.
2. **Where does the SQL live?** Beside the code that uses it · in one place for all of it.
   *Forcing:* you rename a column.
3. **What does the server send back when a book is out?** Which status code, and what words?
   *Forcing:* the person on the React page needs to know what to do next.

## Research targets

- **What does a driver do, and what's in a connection string? — 25 min.**
  Read the first page of your driver's documentation from the table above.
  **Done when:** you can name every part of the string, and which part is secret.
- **How do I pass someone's text in safely? — 25 min.**
  Read OWASP's [SQL Injection Prevention](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html), only as far as the first defence.
  **Done when:** you can say why sending values separately works, when adding backslashes doesn't always.
- **Why does every server use a connection pool? — 25 min.**
  Read node-postgres on [transactions](https://node-postgres.com/features/transactions), and look up *connection pool*.
  **Done when:** you can explain the third trap with a drawing.

## Out of scope

ORMs, sign-in, GraphQL, deploying. → parking lot.

## Measure ritual

Fill in one row per language.

| Language | Silly title saved safely? | `lend` undone when the second step fails? | Lines of code |
|---|---|---|---|
| JavaScript | | | |
| Python | | | |
| Java | | | |
| C++ | | | |

Then have two of the programs lend the last copy at the same time.

**Enough for now:** two rows are full, and only one program gets the last copy. Write the date and stop. Java and C++ are their own sittings.

## Hint ladder

<details><summary>My count is "3" instead of 3</summary>

**Orient:** the database can count higher than a JavaScript number can hold exactly.

**Approach:** the driver gives you text so that nothing is lost. Decide where to turn it into a number, and whether it could ever be too big.

</details>

<details><summary>It says it worked, but the row isn't there</summary>

**Orient:** is the row missing, or not saved *yet*?

**Approach:** look at the last column of the table in the Briefing.

</details>

<details><summary>C++ compiles, but won't link</summary>

**Orient:** the compiler found the header, but the linker didn't find the library.

**Approach:** `libpqxx` sits on top of PostgreSQL's own C library, `libpq`, so you need both. Look up `pkg-config`.

</details>

## The slow walk

1. Connect and `SELECT 1` in your first language.
2. `list`, then `add`. **Check:** the silly title.
3. `rename` and `remove`. **Check:** what happens with an id that doesn't exist?
4. `lend`, as a transaction. **Check:** break it halfway.
5. The same in the second language.
6. The server and its four routes. **Check:** try them without React.
7. The React page. **Check:** search everything the browser received for your password.
8. Another day: Java. Another day: C++.

## Prove it — the three rooms

- **Interview:** "How do you connect to a database from Java?" Answer with the five steps, then say what's particular to Java.
- **Design review:** someone wants to connect React straight to the database to save time. Explain what a visitor could then do.
- **Meetup:** "The same five steps, in four languages, on one database."

**Reach-backs:** M52, for Python in more depth · M51, for Java the way companies write it.

---

<a id="m100"></a>
# M100 — Not Only SQL · the other kinds, and how to choose · (S)

> **Story.** As someone asked "SQL or NoSQL?", I want to have used both on the same problem, so that my answer comes from experience and not from a slogan.
>
> **MVP.** The Lending Desk's data in MongoDB, a page of honest comparison, and your own spoken answer.
>
> **Acceptance criteria.**
> - You did CRUD on documents, and answered three of M97's ten questions with them.
> - You found one question that got easier, and one that got harder.
> - You can name five kinds of database and one good use for each.
> - You answered "do you know databases?" out loud in about a minute, and it was true.

## Ground Floor — The same loan, another shape

*Read this before the Briefing. It assumes M97 and M98. It does not assume you've used anything that isn't SQL.*

### GF.1 — The picture first

```
 RELATIONAL                            DOCUMENT
 members   loans   books               one member, with everything inside
 ┌─────┐ ┌──────┐ ┌──────┐             {
 │     │◀┤      ├▶│      │               name: "Amara",
 └─────┘ └──────┘ └──────┘               loans: [
 facts in one place,                       { title: "Kindred", due: "Jan 5" }
 joined when you ask                     ]
                                       }
                                       kept the way you'll read it
```

### GF.2 — Write one by hand

**Do:** on paper or in a `.json` file, write Amara and her two loans as one document. Then write one *book* with everyone who has borrowed it.

### GF.3 — Run it and observe

**Notice and leave alone:**

1. **The title "Kindred" is now in several places. Correct its spelling.** How many places did you change? That's the first decision.
2. **Ask "who has Kindred right now?" of your member documents.** What do you have to look through? That's the second research target.
3. **Save a member with `nmae` instead of `name` in MongoDB.** Did anything stop you? That's M100's first trap.

### GF.4 — Hand-off: what's yours in M100

| Ground Floor left this… | M100 asks you to… |
|---|---|
| One document on paper | A small collection you can question |
| A feeling about which is nicer | A comparison with evidence |
| Some names you've heard | One sentence for each kind |

### GF.5 — Check yourself before moving on

- In which shape does each fact live in exactly one place?

## Briefing

"NoSQL" isn't one thing. It means "the ones that aren't relational", and they have little in common with each other:

| Kind | Examples | Think of it as | Good for |
|---|---|---|---|
| Relational (SQL) | PostgreSQL, MySQL, SQLite, SQL Server | Linked tables with rules | Most things. Start here |
| Document | MongoDB, Firestore | A folder of JSON | Things read whole, whose shape varies |
| Key-value | Redis, Valkey | A giant dictionary | Caches, sessions, counters |
| Wide-column | Cassandra | Huge tables spread over many machines | Endless writes, such as sensor data |
| Graph | Neo4j | Dots and lines | "Friends of friends who read this" |
| Search | Elasticsearch, OpenSearch | The index at the back of a book | Typing a few words and finding documents |
| Vector | pgvector, inside PostgreSQL | A map where similar things sit close | "Find passages like this one", AI features |

The real difference isn't speed or age. With tables, you store facts, and decide the questions later. With documents, you usually **decide the questions first**, and store the data in the shape of the answer.

The kinds also borrow from each other. PostgreSQL stores JSON well, and MongoDB has transactions across documents. So the choice is about what's *natural*, not what's possible.

## The trap

1. **"No schema."** There's always a shape. If the database doesn't hold it, every program that reads the data has to.
2. **"NoSQL is faster" or "SQL doesn't scale".** Faster at what, with how much data? Without those two answers, it isn't an argument.
3. **A list that grows forever inside one document.** Ten years of loans inside one book gets slow, then hits a size limit.
4. **Treating a cache as the only copy.** Redis can write to disk, but how much you could lose depends on its settings.

## The feature

- The Lending Desk in MongoDB: CRUD, and three of your ten questions.
- One page: the same three questions, both ways, and which was easier.
- **Extra:** count page views in Redis or Valkey.

## Decision map

1. **Inside or pointed to?** Put the loans inside the member · keep them separate and point to them.
   *Forcing:* what do you always read together, and what keeps growing?
2. **What would make you choose documents** for a real project? Write the sentence.
3. **Do you need a second database at all?**
   *Forcing:* who keeps the two in agreement, and what happens on the day they aren't?

## Research targets

- **What kinds of database are there, and what is each for? — 25 min.**
  Take the table above. For each kind, find one real product or company that uses it, and why.
  **Done when:** you can cover the last column and fill it in yourself.
- **How do I shape data as documents? — 25 min.**
  Read MongoDB's [Data Modeling](https://www.mongodb.com/docs/manual/data-modeling/) introduction, then its [best practices](https://www.mongodb.com/docs/manual/data-modeling/best-practices/).
  **Done when:** you can say when to put things inside, and when to point.
- **How do I choose, out loud? — 25 min.**
  No reading. Pick three apps you use every day, and say which database you'd choose for each, and why.
  **Done when:** each answer mentions what the app *asks* of its data.

## Out of scope

Running clusters, the CAP theorem beyond one paragraph, data warehouses, building AI search. → parking lot.

## Measure ritual

| Question from M97 | Lines in SQL | Lines in MongoDB | Which was more natural? |
|---|---|---|---|
| | | | |
| | | | |
| | | | |

**Enough for now:** the table is full, and at least one row goes each way. Write the date and stop.

## Hint ladder

<details><summary>Everything I do in MongoDB turns into a join</summary>

**Orient:** you've brought your tables with you.

**Approach:** start from one screen of the app. What does it show? Try storing exactly that as one document.

</details>

## The slow walk

1. Write the documents by hand.
2. Run MongoDB, and do CRUD on members in its shell.
3. Decide: inside or pointed to.
4. Answer three of the ten questions.
5. Correct a title everywhere it appears. Write down how that felt.
6. Fill in the table, and practise the answer on the [next page](#do-you-know-databases).

## Prove it — the three rooms

- **Interview:** "SQL or NoSQL?" Reply with a question about the data, then an answer.
- **Design review:** a team picks MongoDB "because we don't know the schema yet". Say what's fair in that, and what isn't.
- **Meetup:** "I built the same small thing both ways, and here's where each one hurt."

**Reach-back:** M85, for the database inside the browser.

---

<a id="do-you-know-databases"></a>
# "Do you know databases?"

Keep this page open the evening before an interview.

### The one-minute answer

Fill in the blanks with things you really did. Say it out loud three times, then stop rehearsing.

> "Yes. I'm most comfortable with **____**. I built **____**, with tables for **____**, and I can write joins and grouping by hand. I've worked with transactions: I once made two people take the last copy of a book on purpose, to see how it goes wrong, and fixed it by **____**. I've connected to it from **____** and **____**. I've also used **____** for documents, and I'd choose it when **____**. What are you using here?"

It works because it's specific, it's true, and it ends with a question.

### The questions that usually follow

Try each one before opening it.

<details><summary>What's the difference between SQL and NoSQL?</summary>

SQL databases keep facts in linked tables with fixed rules, and you can ask new questions later. NoSQL is a family of others, such as documents, key-value and graphs. They're usually shaped around the questions you already know you'll ask.

</details>

<details><summary>What's CRUD?</summary>

Create, read, update, delete. In SQL: `INSERT`, `SELECT`, `UPDATE`, `DELETE`. On the web, roughly: `POST`, `GET`, `PUT` or `PATCH`, and `DELETE`.

</details>

<details><summary>What's ACID?</summary>

Four promises about transactions: all or nothing, the rules always hold, people working at once don't corrupt each other's work, and committed means saved. Then tell the story of the last copy.

</details>

<details><summary>What's the difference between JOIN and LEFT JOIN?</summary>

`JOIN` keeps only the rows that match on both sides. `LEFT JOIN` keeps everything on the left, with blanks where nothing matched. "All members, including those who never borrowed anything" needs a `LEFT JOIN`.

</details>

<details><summary>What's an index, and why not index everything?</summary>

A sorted shortcut to rows, like the index in a book. Each one has to be updated on every write and takes up space, so you add them for the searches you actually do.

</details>

<details><summary>What's normalization?</summary>

Storing each fact once and pointing to it, so that it can't disagree with itself. Sometimes you copy a fact on purpose to make reading faster, and then keeping the copies in step is your job.

</details>

<details><summary>How do you prevent SQL injection?</summary>

Send the query and the values separately, using parameters. Never build SQL by gluing in someone's text.

</details>

<details><summary>How does React connect to a database?</summary>

It doesn't. It calls a server, and the server talks to the database. The browser must never hold the password.

</details>

### When you don't know

"I haven't used that one. I've used ____, which I think solves a similar problem. How do you use it here?" That's a good answer. Don't bluff, because the next question will find it.

---

<a id="whats-current-volume-xii"></a>
# What's current in databases, December 2026

Databases change slowly, and almost everything here will still be true in ten years. These are the few things worth checking.

| Topic | Where it stands |
|---|---|
| PostgreSQL | [Version 19](https://www.postgresql.org/about/news/postgresql-19-released-3449/) came out in November 2026. Any supported version is fine for this volume |
| SQLite inside Node | `node:sqlite` needs no installation. It was still marked [release candidate](https://nodejs.org/api/sqlite.html) at last check, and turns foreign keys on for you |
| Redis and Valkey | Valkey is a separate project that grew out of Redis. For the basics they work alike, but newer Redis files [don't open in Valkey](https://valkey.io/topics/migration/) |

---

<a id="closing-test-volume-xii"></a>
# The lending desk drill

This is the whole volume in one sitting.

1. Delete the database and rebuild it from your scripts. **It's back.**
2. Answer "who has which book right now?" in SQL, from memory. **It runs first or second time.**
3. Try to lend a book that doesn't exist. **The database refuses.**
4. Lend the last copy from two programs, in two languages, at once. **One succeeds.**
5. Add the book `Robert'); DROP TABLE loans;--`. **It's just a book.**
6. Stop the database abruptly, and start it. **Everything committed is there.**
7. Open the React page. **It shows all of this, and knows no password.**
8. Say your one-minute answer to another person. **Every word is true.**

If the drill passes, then the next time someone asks whether you know databases, the answer is yes.
