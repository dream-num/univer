# Check accepted supplier rows against a quotation

A supplier splits four seats across two lines and offers two prices for support. Which price did you accept? Keep the review in Sheets and pass just the accepted values and their row numbers to your application. You can try the comparison in Node.js without opening the editor.

## Review the import in Sheets

Continue from the [quotation example](../README.md#connect-your-application-to-editable-content) in a fresh copy of the quick start. The quote uses columns A through D. Run this once in the same scope as `sheet` with F1:I5 empty.

```js
sheet.getRange('F1:I5').setValues([
  ['Decision', 'Item', 'Quantity', 'Unit price'],
  ['accept', 'Seats', 1, 25],
  ['accept', 'Seats', 3, 25],
  ['hold', 'Support', 1, 100],
  ['accept', 'Support', 1, 105],
])

const save = document.createElement('button')
save.textContent = 'Download accepted lines'
save.onclick = () => {
  const range = sheet.getRange('F2:I5')
  if (range.getFormulas().some(row => row.some(Boolean))) {
    return alert('Use literal values in the import range.')
  }

  const rows = range.getValues()
  if (rows.some(([decision]) => decision !== 'accept' && decision !== 'hold')) {
    return alert('Set every decision to accept or hold.')
  }
  const accepted = rows.flatMap(([decision, ...line], index) =>
    decision === 'accept' ? [[index + 2, ...line]] : [],
  )
  if (!accepted.length) return alert('Accept at least one line.')

  const file = new Blob([JSON.stringify(accepted)], { type: 'application/json' })
  const link = document.createElement('a')
  link.download = 'accepted.json'
  link.href = URL.createObjectURL(file)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
document.body.prepend(save)
```

To try your own four lines, paste values into G2:I5, review every decision in F and finish editing before clicking **Download accepted lines**. The button reads F2:I5 at click time. For a larger paste, extend that range through the last row you reviewed. Row numbers refer to this snapshot, even after a sort.

## Compare the lines in Node.js

Put the download in an empty private folder. To skip the browser step, save this sample as `accepted.json`. Row 4 stays in the editor.

```json
[[2,"Seats",1,25],[3,"Seats",3,25],[5,"Support",1,105]]
```

Save the following as `reconcile.mjs`. The application owns the approved quote, including the edit to four seats. This sample accepts up to 1,000 lines. Quantities and prices use whole units. Check prices per line before adding quantities so two price errors cannot cancel each other out.

```js
export function reconcile(rows) {
  const quote = new Map([
    ['Seats', { ordered: 4, price: 25, received: 0 }],
    ['Support', { ordered: 1, price: 100, received: 0 }],
  ])
  const seen = new Set()
  const issues = []
  if (!Array.isArray(rows) || !rows.length || rows.length > 1000) {
    throw new Error('Expected one to 1,000 accepted lines')
  }

  for (const line of rows) {
    if (!Array.isArray(line) || line.length !== 4) throw new Error('Invalid line')
    const [row, item, quantity, price] = line
    const entry = quote.get(item)
    if (!Number.isInteger(row) || row < 2 || row > 1001 || seen.has(row)) {
      throw new Error('Expected distinct rows from 2 to 1001')
    }
    if (!entry || !Number.isSafeInteger(quantity) || quantity < 1 ||
        !Number.isSafeInteger(entry.received + quantity) ||
        !Number.isSafeInteger(price) || price < 0) {
      throw new Error(`Check the item, quantity and price in row ${row}`)
    }
    seen.add(row)
    if (price !== entry.price) {
      issues.push({ row, item, expectedPrice: entry.price, receivedPrice: price })
    }
    entry.received += quantity
  }
  for (const [item, { ordered, received }] of quote) {
    if (ordered !== received) issues.push({ item, ordered, received })
  }
  return issues
}
```

Run these checks from the same folder with Node.js and a POSIX shell. They cover split lines, a missing quantity and a repeated worksheet row before printing your result.

```bash
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reconcile } from './reconcile.mjs'

const split = [[2, 'Seats', 1, 25], [3, 'Seats', 3, 25], [4, 'Support', 1, 100]]
assert.deepEqual(reconcile(split), [])
assert.deepEqual(reconcile(split.slice(1)), [{ item: 'Seats', ordered: 4, received: 3 }])
assert.throws(() => reconcile([...split, split[0]]), /distinct/)

console.log(reconcile(JSON.parse(readFileSync('accepted.json', 'utf8'))))
JS
```

The seats match. Row 5 shows an expected price of 100 and a received price of 105. Try accepting row 4 and holding row 5 instead. With that new download the result is `[]`.

## Run a larger check in a separate process

For four rows, the direct call is enough. When a longer reconciliation needs to survive a restart, send the accepted snapshot to your existing worker.

For a first worker, try the same sample with a local SQLite queue on one persistent disk. Use macOS or Linux with Node.js 24.24+ on 24.x or 26.15.1+ on 26.x. Start with the original sample and a fresh folder containing both files. Keep both the JSON input and the result within 256 KiB each. No account is needed.

```bash
npx --workspaces=false --ignore-scripts @primitivesystemsdev/first-worker@0.88.0 --init --from './reconcile.mjs#reconcile'
```

Skip the generator's other demo. Review `first-job/job.json` and the function before importing it. Save the request once.

```bash
node first-job/worker.mjs check-module &&
node first-job/worker.mjs request quote-1 --input-file accepted.json
```

Even if you missed the reply, reopen the same folder and check the original bytes. Keep the input file unchanged, including whitespace.

```bash
node first-job/worker.mjs confirm quote-1 --input-file accepted.json
```

For `pending` with no active worker, run the next command. Skip it for `succeeded`. Stop on a conflict, an error or an unknown status.

```bash
node first-job/worker.mjs work-checked quote-1 --input-file accepted.json
```

After `succeeded`, read the saved report. It still flags row 5 even if someone has since edited the sheet.

```bash
node first-job/worker.mjs result-checked quote-1 --input-file accepted.json
```

In your own app, submit the same JSON through the import form instead of downloading it. Authorize the user, validate the rows and save the exact bytes with a server-assigned ID, owner and quote revision. With this local queue, the Node.js handler can call `requestJobChecked(id, bytes)` from `./first-job/client.mjs`. Check access again before reading the result. Use `readJobStatusChecked(id, bytes)` after an uncertain save.
