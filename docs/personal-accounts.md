# Personal account contracts

## SMS open registration 0.4.0

The private SMS service accepts every valid mainland +86 mobile number. Only successful verification by the provider identifies the account. The trusted IdP uses the same challenge and verification messages as in 0.3.0.

`contract-impact = breaking` for installations that used the two-number restriction in 0.3.0 (source commit `79f8651c71da6edddadc5428e840198c37b4c415`). Update the API SMS adapter and its Infra contract snapshot together. The adapter reads the existing Keychain configuration and reuses the original number index key, identity binding and account database. It discards the retired list when the operator next saves the configuration. For a rollback to 0.3.0, use that adapter's `serve-open` entry with the same configuration and database so every account can still sign in.

## Low-balance credit grants and account overview 0.5.0

The account API owns this additive public contract. Desktop Native consumes it on behalf of the signed-in account. The overview reads balance, lifetime debit count, latest dated debit and remaining grant eligibility in one account transaction. A balance strictly below 10 points qualifies for an immediate 50-point grant. Each user can receive four grants across devices over their lifetime. The service serializes grants with other ledger activity and records each successful grant and audit together. The caller confirms the displayed revision. Replaying that revision and operation key returns the original receipt. Grants are excluded from debit statistics.

Apply the account migration and start the updated API before enabling the new desktop reader and claim action. Retain the grant receipts and postings during rollback. The preceding unpublished public baseline is `687a043f1ce027a3200cf516c6f838480e24c63b`. The 0.4.0 paths continue to serve their original readers.

## Account debit history 0.4.0

The public account API adds a private, paginated view of settled debit postings. The account owns the amount and timestamp. A desktop may supply only the task's display title and frozen model for an admitted send. Older clients can omit both. The optional labels are separate from the conversation body and cannot authorize execution. Previously unlabelled sends can receive a snapshot from the originating desktop. Deleting a chat or changing devices does not remove the account's record. The unfiltered history includes undated legacy entries.

Deploy the account migration and API before the Desktop reader. The original postings, pricing, SMS and execution operations remain compatible with 0.3.0 clients. A rollback can retain the expanded schema and its snapshots. The private SMS and execution contracts stay at 0.3.0.

## FEAT-179 local candidate 0.3.0

The three personal OpenAPI documents version together. Install the API, dedicated IdP and native readers from the same reviewed commit before enabling the account-first entry. The SMS producer in API supports the restricted FEAT-178 installation during transition. Open registration retains the original protected number index, issuer, subject and charged attempts. Aliyun PNVS controls per-number frequency, concurrent sends and validity of repeated codes. The IdP presents the supplier decision in the login form. The operator manages the shared spending budget. A new budget period requires an operator allocation.

Desktop reads the account journal and imported journal separately. Revisions order a single book, and its cursor pins one reader and snapshot. Only the account journal contributes to the spendable balance. Pricing detail reports original evidence coverage. Only account-native conversations can be continued through the existing creator, permission and balance checks. The local Demo chat and scheduled-plan stores are excluded from import. Imported billing references identify settled usage inside the ledger. They do not resolve to a chat or grant dispatch rights.

The independently authenticated settlement service submits an observed receipt for a pre-registered source operation. API owns the tariff and original root allocation. Repeated delivery has zero additional effect. Host and IdP certificates cannot use that operation. Import and cutover stay within the private operator boundary. Neither the native reader nor a Host supplies a transfer amount or target owner.

The two proposed conversation-history reads in the unpublished 0.2.0 candidate were withdrawn before routing. The released baseline and the FEAT-178 account operations retain their wire shapes. A new reader must treat a missing history endpoint on an older API as unavailable. Before cutover a rollback may retain restricted sign-in. After cutover only an account-aware reader may resume, with original bindings, budget reservations and ledger history preserved.

## FEAT-178 baseline 0.1.0

FEAT-178 is an additive local candidate. The public producer is yijie-api, consumed by Desktop Native. The private execution producer is yijie-api and its consumer is the bound Agent Host. The private SMS adapter acts only for the dedicated Keycloak realm. The existing anonymous, v2 task, Demo worker and provider identities are separate.

The public OpenAPI is in `openapi/public/personal-accounts.yaml`. Private mTLS operations are in `openapi/internal/personal-execution.yaml` and `openapi/internal/personal-sms.yaml`. Settlement imports the existing CreditEvent schema. The authorized client, SMS assurance, issuer and audience are verified before onboarding. All scoped operations verify current membership and creator. A fresh account gets one 3000-hundredths posting. Positive settled balance is required for new sends. An acknowledged send can settle below zero. Replays and late facts stay with the original account.

Generate the Go/TypeScript boundary types with `node scripts/generate-personal-accounts.mjs`; use `--check` for read-only comparison. Downstream local builds pin the source and generated bytes at an immutable commit. Ship provider support before enabling the new launcher. Rollback disables new admissions and leaves accepted operations, balances, receipts and existing Demo state available to their compatible readers.
