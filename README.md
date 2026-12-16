# CrateFair

CrateFair builds printable packing slips for school book-donation coordinators. Enter anonymous classroom requests and donated lots, with quantities, language codes and reading bands. [Open the packing desk](https://estona815.github.io/cratefair-genhacks-2026/packing.html) or [download the tested ZIP](https://github.com/estona815/cratefair-genhacks-2026/archive/de1bb72600d5a6ee23bb020e0c9ab86ad8b58db0.zip), extract it and open **packing.html**. This file works on its own in a current browser, without installation or a network connection.

**Check before packing.** Choose **Edit sheets**, replace the donated lots with `DRAFT`, then choose **Build plan**. With the error visible, open the browser’s print preview. It should show only “Packing slips paused”. Close the preview and cancel the edit. Preview again to see the original slips. The older `index.html` can print a previous plan during an edit, so use **packing.html** for packing runs.

## Reproduce the packing run without video

Open the [packing desk](https://estona815.github.io/cratefair-genhacks-2026/packing.html) in a fresh tab. The four sample classrooms receive 3, 2, 2 and 3 books. The original plan code is `1E6B-BA12-0291-B025`.

Choose **Edit sheets**. Replace the entire **Donated lots** sheet with the CSV below, keep the classroom requests unchanged and choose **Build plan**. The last row adds one fictional Spanish book that only Willow accepts.

```csv
lot,language,level,copies
Atlas of Tides,en,3,3
Cuentos del Sol,es,2,2
Little Comet,en,1,3
Night Index,en,7,2
Paper Planet,en,2,2
Luna,es,4,1
```

The desk should now show **11 / 15** packed. Alder reaches 4/5, Birch and Cedar each receive 2/3, and Willow keeps 3/4. The two copies of Night Index still have no match.

Why did Alder gain a book? The offer preview describes one possible swap involving Atlas of Tides. When you rebuild from the full inventory, the solver instead assigns one Paper Planet to Alder and gives Luna to Willow. Both routes meet the same classroom counts. Use the rebuilt slips to pack.

Choose **Export TSV** and open **Print slips**. The filename and all four slips should carry the same new plan code, `8ACF-B811-DFDA-0F0C`. This example is synthetic. Codes apply to the linked version and these exact inputs.

## Try the example

Ten of twelve donated copies match the sample requests. Filling each room alphabetically packs ten and leaves Birch with one of its three books. CrateFair also packs ten, assigning Alder 3/5, Birch 2/3, Cedar 2/3 and Willow 3/4. Two level-seven copies remain unassigned. Use **Edit sheets** to change a quantity, language list or level range. Press **Build plan**, then **Export TSV** or **Print slips**. An invalid sheet leaves the last complete plan intact.

## Test a donation before opening the crates

In the default sample, expand **What should we ask donors for?** The target of two thirds needs one additional copy. Under **Could one different book help?**, select **es** and level **4**. Willow can take the Spanish book and pass Atlas of Tides to Alder. Every room then reaches two thirds. Select **67%** and the very same offer leaves two copies outstanding. Two out of three rounds to 67% but falls short of an exact 67% target.

The offer is a preview. Exporting here still gives the original plan. Confirm suitability, add the actual title to the stock sheet and rebuild before printing. The new solution can use a different assignment. The recorded demo predates the preview.

Run `node compare.cjs` to compare the minimum share on 81 synthetic variations of this sample. Taking turns ties CrateFair 66 times. CrateFair improves the minimum in the other 15, each time allocating fewer copies to at least one room than taking turns does.

## Keep one plan per packing run

Match the plan code at the top of the desk to **every printed slip** and the TSV filename. If the codes differ, set those slips aside and reprint the current set. For example, two rooms requesting two copies each can split three available copies 2 and 1. Raising the second request to three changes the split to 1 and 2. Picking the larger slip from each run would call for four copies.

The code is a 64-bit FNV-1a checksum of the sorted packing results and remaining stock. Reordering rows alone keeps it stable. Equal results can repeat across donations, and checksums can collide. Check the actual quantities as well. The code does not identify a shipment or authenticate a file. The recorded demo predates this label.

## Input

Paste tab-separated spreadsheet rows or comma-separated CSV with the headers shown in the editor. Each sheet can use either format. Empty rows at the end of a pasted selection are ignored. An incomplete record or a blank row between records still needs correction. A quoted cell may contain a separator or line break. Double each literal quotation mark inside it. For example, the spreadsheet label `Room "B"` is encoded as `"Room ""B"""`. An unmatched opening quote or extra text after a closing quote produces an error and preserves the last complete plan. As with hand-entered labels, outer whitespace is trimmed and Unicode names are normalized before the duplicate check. Use three double quotes on each side to encode a name that itself begins and ends with one double quote. The export is always TSV. Acceptable sizes are 1–12 lots and 1–12 rooms. Copies are integers from 0 to 24 per lot. Each room requests 1–16 copies. Reading levels range from 1 to 8 inclusive. Match the book language against any language in the classroom's list (e.g. en|es). Classroom names and lot labels must be unique within their sheet. These reading bands are organizer-defined and are not a universal reading-level standard. Use fictional or nonidentifying labels. Closing or reloading the tab discards edits.

## Allocation

Each copy is represented by a unit of flow in an inventory-to-classroom graph. Edges between lots and rooms exist only when language and reading level match. The allocator compares **the sorted list of request-fulfillment fractions, smallest first**. For instance, a plan with ratios [1/2, 2/3] is preferred over [1/3, 1]. Equal scores are resolved deterministically by canonical input order. Equal-score allocations can still differ in titles.

For each possible positive fulfillment fraction, we count how many rooms reach it. Compare the counts starting with the smallest threshold. This gives the same ordering as comparing sorted room ratios. A room gaining one copy crosses a consecutive set of thresholds. Reward all crossed thresholds using separate positional digits in base (rooms + 1), which prevents carries. BigInt avoids floating point in the objective; integer cross products compare ratios. Successive shortest augmenting paths optimize those rewards and allow earlier assignments to move via residual edges. The exported plan lists exact copies as well as unassigned stock.

## Check

Run `node --test checks.test.js`. Tests include an independent exhaustive enumeration over 256 small seeded donations, a case requiring reassignment, invalid inputs, row permutations, unmatched lots and a maximum-size sheet. Synthetic examples and oracle checks do not establish coordinator satisfaction or improved reading outcomes. The program cannot assess suitability beyond the input criteria, differentiate book condition, or serve as a student-level recommender. The only baseline is alphabetical first-fit.

## Credits

Created for GenHacks, Open track, during its submission window. OpenAI Codex generated the implementation, sample data, tests and project materials under participant direction. JavaScript, HTML, CSS and Node.js are used. Runtime does not call a model or use a third-party library. Samples are synthetic and include no actual classroom records.


## Can repacking raise the minimum?

The demo gives Alder 3 of 5. To exceed that fraction in every classroom, the minimum whole-copy counts are 4, 2, 2 and 3. That takes 11 copies. Only 10 match any request. The two level-seven books cannot fill the gap.

Look below the remaining stock. For each nonempty group of rooms the browser adds their minimum whole-copy requirements and counts each compatible lot once. It shows a smallest group whose combined requirement exceeds its stock. The current slips demonstrate the achievable fraction. The shortage proves why a higher one is impossible for these inputs. This checks the minimum only. It does not verify the later tie-breaks or identify which books to donate. The recorded demo predates this explanation.
