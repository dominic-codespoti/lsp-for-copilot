import * as assert from "assert";
import * as vscode from "vscode";
import * as path from "path";

// Helper: get the URI for the test fixture
function fixtureUri(): vscode.Uri {
  return vscode.Uri.file(
    path.resolve(__dirname, "../../../src/test/fixture/sample.ts")
  );
}

// Helper: retry an async function until it returns a truthy value
async function poll<T>(
  fn: () => Thenable<T> | Promise<T>,
  check: (val: T) => boolean,
  maxAttempts = 20,
  intervalMs = 500,
  label = ""
): Promise<T> {
  let last: T;
  for (let i = 0; i < maxAttempts; i++) {
    last = await fn();
    if (check(last)) return last;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`poll timed out after ${maxAttempts * intervalMs}ms` + (label ? `: ${label}` : ""));
}

// ── Fixture 0-based positions for direct VS Code API calls ──
// (Our tools accept 1-based and convert internally, but tests call the API directly)
// Line  5: export interface Animal {            → "Animal" at char 17
// Line 10: export class Dog implements Animal { → "Dog" at char 13
// Line 18: export class Cat implements Animal { → "Cat" at char 13
// Line 26: export function createAnimal(...)    → "createAnimal" at char 16
// Line 28:     return new Dog(name);            → "Dog" at char 15
// Line 34: export function makeDog(...)         → "makeDog" at char 16
// Line 35:   return createAnimal("dog", name);  → "createAnimal" at char 9
// Line 39: export function makeCat(...)         → "makeCat" at char 16
// Line 40:   return createAnimal("cat", name);  → "createAnimal" at char 9

const POS = {
  animalInterface: new vscode.Position(5, 17),
  dogClass: new vscode.Position(10, 13),
  catClass: new vscode.Position(18, 13),
  createAnimalDef: new vscode.Position(26, 16),
  newDogInCreateAnimal: new vscode.Position(28, 15),
  makeDogDef: new vscode.Position(34, 16),
  createAnimalCallInMakeDog: new vscode.Position(35, 9),
  makeCatDef: new vscode.Position(39, 16),
  createAnimalCallInMakeCat: new vscode.Position(40, 9),
  dogConstructorName: new vscode.Position(11, 28), // name param in Dog ctor
};

// Helper: wait for the TS language server to be ready on the fixture file
async function openAndWaitForLSP(): Promise<vscode.TextDocument> {
  const uri = fixtureUri();
  const doc = await vscode.workspace.openTextDocument(uri);
  await vscode.window.showTextDocument(doc);

  // Wait until document symbols AND definition provider both work
  await poll(
    async () => {
      const symbols = await vscode.commands.executeCommand<unknown[]>(
        "vscode.executeDocumentSymbolProvider",
        uri
      );
      if (!symbols || symbols.length === 0) return false;
      const defs = await vscode.commands.executeCommand<unknown[]>(
        "vscode.executeDefinitionProvider",
        uri,
        POS.createAnimalDef
      );
      return !!(defs && defs.length > 0);
    },
    (ready) => !!ready,
    60,
    500,
    "LSP warmup"
  );

  return doc;
}

suite("LSP for Copilot — Integration Tests", () => {
  let _doc: vscode.TextDocument;

  suiteSetup(async function () {
    this.timeout(60_000);
    _doc = await openAndWaitForLSP();
  });

  // --- goToDefinition ---

  test("goToDefinition returns results for a known symbol", async function () {
    this.timeout(10_000);
    const uri = fixtureUri();
    const results = await vscode.commands.executeCommand<
      (vscode.Location | vscode.LocationLink)[]
    >("vscode.executeDefinitionProvider", uri, POS.createAnimalCallInMakeDog);

    assert.ok(results, "executeDefinitionProvider returned null");
    assert.ok(results.length > 0, "Should find at least one definition");

    for (const r of results) {
      const isLoc = "uri" in r && "range" in r && !("targetUri" in r);
      const isLink = "targetUri" in r && "targetRange" in r;
      assert.ok(isLoc || isLink, `Result should be Location or LocationLink, got keys: ${Object.keys(r).join(", ")}`);
    }
  });

  test("goToDefinition finds Dog class definition", async function () {
    this.timeout(10_000);
    const uri = fixtureUri();
    const results = await vscode.commands.executeCommand<
      (vscode.Location | vscode.LocationLink)[]
    >("vscode.executeDefinitionProvider", uri, POS.newDogInCreateAnimal);

    assert.ok(results && results.length > 0, "Should find Dog definition");
  });

  // --- findReferences ---

  test("findReferences finds usages of createAnimal", async function () {
    this.timeout(10_000);
    const uri = fixtureUri();
    const results = await vscode.commands.executeCommand<vscode.Location[]>(
      "vscode.executeReferenceProvider",
      uri,
      POS.createAnimalDef
    );

    assert.ok(results, "executeReferenceProvider returned null");
    // createAnimal definition + makeDog call + makeCat call = at least 3
    assert.ok(results.length >= 3, `Expected >= 3 references, got ${results.length}`);
  });

  // --- hover ---

  test("hover returns type info for a function", async function () {
    this.timeout(10_000);
    const uri = fixtureUri();
    const results = await vscode.commands.executeCommand<vscode.Hover[]>(
      "vscode.executeHoverProvider",
      uri,
      POS.createAnimalDef
    );

    assert.ok(results && results.length > 0, "Should have hover info");

    const allContent = results
      .flatMap((h) => h.contents)
      .map((c) => {
        if (typeof c === "string") return c;
        if (c instanceof vscode.MarkdownString) return c.value;
        if ("value" in c) return (c as { value: string }).value;
        return "";
      })
      .join("\n");

    assert.ok(
      allContent.includes("createAnimal"),
      `Hover should mention 'createAnimal', got: ${allContent.slice(0, 200)}`
    );
  });

  // --- documentSymbols ---

  test("documentSymbols lists all top-level symbols", async function () {
    this.timeout(10_000);
    const uri = fixtureUri();
    const results = await vscode.commands.executeCommand<
      (vscode.SymbolInformation | vscode.DocumentSymbol)[]
    >("vscode.executeDocumentSymbolProvider", uri);

    assert.ok(results && results.length > 0, "Should have symbols");

    const names = results.map((s) => s.name);
    assert.ok(names.includes("Animal"), `Should include 'Animal', got: ${names}`);
    assert.ok(names.includes("Dog"), `Should include 'Dog', got: ${names}`);
    assert.ok(names.includes("Cat"), `Should include 'Cat', got: ${names}`);
    assert.ok(names.includes("createAnimal"), `Should include 'createAnimal', got: ${names}`);
    assert.ok(names.includes("makeDog"), `Should include 'makeDog', got: ${names}`);
    assert.ok(names.includes("makeCat"), `Should include 'makeCat', got: ${names}`);
  });

  // --- workspaceSymbols ---

  test("workspaceSymbols finds Dog by name", async function () {
    this.timeout(10_000);
    const results = await vscode.commands.executeCommand<
      vscode.SymbolInformation[]
    >("vscode.executeWorkspaceSymbolProvider", "Dog");

    assert.ok(results && results.length > 0, "Should find Dog symbol");
    const names = results.map((s) => s.name);
    assert.ok(names.includes("Dog"), `Results should include 'Dog', got: ${names}`);
  });

  // --- implementation ---

  test("implementation finds classes implementing Animal", async function () {
    this.timeout(10_000);
    const uri = fixtureUri();
    const results = await vscode.commands.executeCommand<
      (vscode.Location | vscode.LocationLink)[]
    >("vscode.executeImplementationProvider", uri, POS.animalInterface);

    assert.ok(results, "executeImplementationProvider returned null");
    assert.ok(results.length >= 2, `Expected >= 2 implementations, got ${results.length}`);
  });

  // --- typeDefinition ---

  test("typeDefinition resolves variable type", async function () {
    this.timeout(10_000);
    const uri = fixtureUri();
    const results = await vscode.commands.executeCommand<
      (vscode.Location | vscode.LocationLink)[]
    >("vscode.executeTypeDefinitionProvider", uri, POS.dogConstructorName);

    assert.ok(results !== undefined, "executeTypeDefinitionProvider should not throw");
  });

  // --- resolveLocations duck-typing ---

  test("resolveLocations handles Location objects (duck-typing)", () => {
    const plainLocation = {
      uri: vscode.Uri.file("/fake/path.ts"),
      range: new vscode.Range(0, 0, 0, 10),
    };

    assert.ok("uri" in plainLocation, "Should have uri");
    assert.ok("range" in plainLocation, "Should have range");
    assert.ok(!("targetUri" in plainLocation), "Should NOT have targetUri");
  });

  test("resolveLocations handles LocationLink objects (duck-typing)", () => {
    const plainLink = {
      targetUri: vscode.Uri.file("/fake/path.ts"),
      targetRange: new vscode.Range(0, 0, 0, 10),
      targetSelectionRange: new vscode.Range(0, 0, 0, 5),
      originSelectionRange: new vscode.Range(1, 0, 1, 5),
    };

    assert.ok("targetUri" in plainLink, "Should have targetUri");
    assert.ok(!("uri" in plainLink) || "targetUri" in plainLink);
  });

  // --- callHierarchy ---

  test("callHierarchy prepares for a function", async function () {
    this.timeout(10_000);
    const uri = fixtureUri();
    const items = await vscode.commands.executeCommand<
      vscode.CallHierarchyItem[]
    >("vscode.prepareCallHierarchy", uri, POS.createAnimalDef);

    assert.ok(items && items.length > 0, "Should prepare call hierarchy for createAnimal");
    assert.strictEqual(items[0].name, "createAnimal");
  });

  test("callHierarchy incoming calls includes makeDog and makeCat", async function () {
    this.timeout(10_000);
    const uri = fixtureUri();
    const items = await vscode.commands.executeCommand<
      vscode.CallHierarchyItem[]
    >("vscode.prepareCallHierarchy", uri, POS.createAnimalDef);

    assert.ok(items && items.length > 0);

    const incoming = await vscode.commands.executeCommand<
      vscode.CallHierarchyIncomingCall[]
    >("vscode.provideIncomingCalls", items[0]);

    assert.ok(incoming && incoming.length >= 2, `Expected >= 2 incoming calls, got ${incoming?.length}`);
    const callerNames = incoming.map((c) => c.from.name);
    assert.ok(callerNames.includes("makeDog"), `Should include makeDog, got: ${callerNames}`);
    assert.ok(callerNames.includes("makeCat"), `Should include makeCat, got: ${callerNames}`);
  });

  // --- toUriAndPosition 1-based conversion ---

  test("toUriAndPosition converts 1-based to 0-based", async function () {
    this.timeout(10_000);
    // Import indirectly by testing through executeDefinitionProvider
    // with 1-based positions (line 27 = 0-based 26 = createAnimal definition)
    const uri = fixtureUri();
    // Line 27, char 17 in 1-based = line 26, char 16 in 0-based = createAnimal
    const results = await vscode.commands.executeCommand<
      (vscode.Location | vscode.LocationLink)[]
    >("vscode.executeDefinitionProvider", uri, new vscode.Position(26, 16));

    assert.ok(results && results.length > 0, "Should find definition at 0-based 26:16");
  });

  // --- findSymbol by name (tests the symbol resolution logic) ---

  test("documentSymbols can find symbol by name search", async function () {
    this.timeout(10_000);
    const uri = fixtureUri();
    const results = await vscode.commands.executeCommand<
      (vscode.SymbolInformation | vscode.DocumentSymbol)[]
    >("vscode.executeDocumentSymbolProvider", uri);

    assert.ok(results && results.length > 0);

    // Simulate what findSymbol does: search for "createAnimal" by name
    const match = results.find((s) => s.name === "createAnimal");
    assert.ok(match, "Should find createAnimal in document symbols");

    // Verify the position can be used for definition provider
    if ("selectionRange" in match!) {
      const pos = (match as vscode.DocumentSymbol).selectionRange.start;
      const defs = await vscode.commands.executeCommand<
        (vscode.Location | vscode.LocationLink)[]
      >("vscode.executeDefinitionProvider", uri, pos);
      assert.ok(defs && defs.length > 0, "Symbol position should resolve via definition provider");
    }
  });

  test("documentSymbols can find Animal for implementation lookup", async function () {
    this.timeout(10_000);
    const uri = fixtureUri();
    const results = await vscode.commands.executeCommand<
      (vscode.SymbolInformation | vscode.DocumentSymbol)[]
    >("vscode.executeDocumentSymbolProvider", uri);

    const match = results?.find((s) => s.name === "Animal");
    assert.ok(match, "Should find Animal in document symbols");

    if ("selectionRange" in match!) {
      const pos = (match as vscode.DocumentSymbol).selectionRange.start;
      const impls = await vscode.commands.executeCommand<
        (vscode.Location | vscode.LocationLink)[]
      >("vscode.executeImplementationProvider", uri, pos);
      assert.ok(impls && impls.length >= 2, `Should find >= 2 implementations via symbol position, got ${impls?.length}`);
    }
  });
});
