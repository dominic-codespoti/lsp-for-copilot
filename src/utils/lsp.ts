import * as vscode from "vscode";
import type { ResolvedLocation } from "../types.js";

const SNIPPET_LINES = 3;
const RETRY_DELAY_MS = 500;

/**
 * Normalize Location | LocationLink into a uniform ResolvedLocation.
 * Uses duck-typing instead of instanceof because executeCommand returns
 * plain objects, not actual vscode.Location instances.
 */
export function resolveLocations(
  results: (vscode.Location | vscode.LocationLink)[]
): ResolvedLocation[] {
  return results.map((loc) => {
    // LocationLink has targetUri; Location has uri
    if ("targetUri" in loc) {
      const link = loc as vscode.LocationLink;
      return { uri: link.targetUri, range: link.targetRange };
    }
    // Location
    const location = loc as vscode.Location;
    return { uri: location.uri, range: location.range };
  });
}

/**
 * Read ±SNIPPET_LINES around a position from a document.
 */
export async function readSourceSnippet(
  uri: vscode.Uri,
  line: number,
  contextLines: number = SNIPPET_LINES
): Promise<string> {
  try {
    const doc = await vscode.workspace.openTextDocument(uri);
    const startLine = Math.max(0, line - contextLines);
    const endLine = Math.min(doc.lineCount - 1, line + contextLines);
    const range = new vscode.Range(startLine, 0, endLine, doc.lineAt(endLine).text.length);
    const text = doc.getText(range);

    // Add line numbers for context
    const lines = text.split("\n");
    return lines
      .map((l, i) => {
        const lineNum = startLine + i + 1; // 1-based display
        const marker = lineNum === line + 1 ? ">" : " ";
        return `${marker} ${lineNum.toString().padStart(4)} | ${l}`;
      })
      .join("\n");
  } catch {
    return "(source not available)";
  }
}

/**
 * Format a resolved location as a human + LLM readable string with source context.
 */
export async function formatLocation(loc: ResolvedLocation): Promise<string> {
  const path = loc.uri.fsPath;
  const line = loc.range.start.line;
  const char = loc.range.start.character;
  const snippet = await readSourceSnippet(loc.uri, line);
  return `${path}:${line + 1}:${char + 1}\n${snippet}`;
}

/**
 * Format multiple locations, with a cap to respect token budgets.
 */
export async function formatLocations(
  locations: ResolvedLocation[],
  maxResults: number = 20
): Promise<string> {
  const capped = locations.slice(0, maxResults);
  const formatted = await Promise.all(capped.map(formatLocation));
  let result = formatted.join("\n\n---\n\n");

  if (locations.length > maxResults) {
    result += `\n\n... and ${locations.length - maxResults} more results (truncated)`;
  }

  return result;
}

/**
 * Format a vscode.SymbolKind enum value to a readable string.
 */
export function symbolKindName(kind: vscode.SymbolKind): string {
  const names: Record<number, string> = {
    [vscode.SymbolKind.File]: "File",
    [vscode.SymbolKind.Module]: "Module",
    [vscode.SymbolKind.Namespace]: "Namespace",
    [vscode.SymbolKind.Package]: "Package",
    [vscode.SymbolKind.Class]: "Class",
    [vscode.SymbolKind.Method]: "Method",
    [vscode.SymbolKind.Property]: "Property",
    [vscode.SymbolKind.Field]: "Field",
    [vscode.SymbolKind.Constructor]: "Constructor",
    [vscode.SymbolKind.Enum]: "Enum",
    [vscode.SymbolKind.Interface]: "Interface",
    [vscode.SymbolKind.Function]: "Function",
    [vscode.SymbolKind.Variable]: "Variable",
    [vscode.SymbolKind.Constant]: "Constant",
    [vscode.SymbolKind.String]: "String",
    [vscode.SymbolKind.Number]: "Number",
    [vscode.SymbolKind.Boolean]: "Boolean",
    [vscode.SymbolKind.Array]: "Array",
    [vscode.SymbolKind.Object]: "Object",
    [vscode.SymbolKind.Key]: "Key",
    [vscode.SymbolKind.Null]: "Null",
    [vscode.SymbolKind.EnumMember]: "EnumMember",
    [vscode.SymbolKind.Struct]: "Struct",
    [vscode.SymbolKind.Event]: "Event",
    [vscode.SymbolKind.Operator]: "Operator",
    [vscode.SymbolKind.TypeParameter]: "TypeParameter",
  };
  return names[kind] ?? "Unknown";
}

/**
 * Build a vscode.Uri + vscode.Position from file path + 1-based line/character.
 * Opens the document first so the LSP server has it loaded.
 */
export async function toUriAndPosition(
  filePath: string,
  line: number,
  character: number
): Promise<{ uri: vscode.Uri; position: vscode.Position }> {
  const uri = vscode.Uri.file(filePath);
  // Ensure the document is open so the language server can serve requests for it
  await vscode.workspace.openTextDocument(uri);
  return {
    uri,
    // Input is 1-based (matches editor display); convert to 0-based for VS Code API
    position: new vscode.Position(Math.max(0, line - 1), Math.max(0, character - 1)),
  };
}

/**
 * Format a 1-based position label for error messages.
 */
export function positionLabel(filePath: string, line: number, character: number): string {
  const short = filePath.replace(/^.*[\\/]/, "");
  return `${short}:${line}:${character}`;
}

/**
 * Execute an LSP command with one retry after a short delay if the first attempt
 * returns an empty/null result. Helps when the language server is still indexing.
 */
export async function executeWithRetry<T>(
  fn: () => Thenable<T | undefined | null>,
  isEmpty: (result: T | undefined | null) => boolean = (r) => !r || (Array.isArray(r) && r.length === 0)
): Promise<T | undefined | null> {
  let result = await fn();
  if (isEmpty(result)) {
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    result = await fn();
  }
  return result;
}

/**
 * Create a LanguageModelToolResult with a single text part.
 */
export function textResult(text: string): vscode.LanguageModelToolResult {
  return new vscode.LanguageModelToolResult([
    new vscode.LanguageModelTextPart(text),
  ]);
}
