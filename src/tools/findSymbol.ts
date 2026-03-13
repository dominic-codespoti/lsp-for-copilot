import * as vscode from "vscode";
import type { ISymbolInput } from "../types.js";
import {
  resolveLocations,
  formatLocations,
  readSourceSnippet,
  symbolKindName,
  executeWithRetry,
  textResult,
} from "../utils/lsp.js";

/**
 * A composite tool that resolves a **symbol name** to a position, then optionally
 * executes a follow-up LSP command (definition, references, implementation, etc.)
 * in a single call.  This avoids the multi-step position-guessing dance that
 * LLMs struggle with.
 */
export class FindSymbolTool
  implements vscode.LanguageModelTool<ISymbolInput>
{
  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<ISymbolInput>
  ) {
    const { filePath, symbolName, action } = options.input;
    const short = filePath.replace(/^.*[\\/]/, "");
    const msg = action
      ? `Finding symbol "${symbolName}" in ${short} → ${action}`
      : `Finding symbol "${symbolName}" in ${short}`;
    return { invocationMessage: msg };
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<ISymbolInput>,
    _token: vscode.CancellationToken
  ): Promise<vscode.LanguageModelToolResult> {
    const { filePath, symbolName, action } = options.input;
    const uri = vscode.Uri.file(filePath);

    // Open the document so the LSP has it loaded
    await vscode.workspace.openTextDocument(uri);

    // Step 1: Get all symbols in the document
    const symbols = await vscode.commands.executeCommand<
      (vscode.SymbolInformation | vscode.DocumentSymbol)[]
    >("vscode.executeDocumentSymbolProvider", uri);

    if (!symbols?.length) {
      return textResult(
        `No symbols found in ${filePath}. The language server may still be loading — try again in a moment.`
      );
    }

    // Step 2: Find matching symbol(s)
    const matches = this.findMatching(symbols, symbolName);

    if (!matches.length) {
      // List top-level symbol names to help the LLM self-correct
      const available = this.topLevelNames(symbols).slice(0, 30);
      return textResult(
        `Symbol "${symbolName}" not found in ${filePath.replace(/^.*[\\/]/, "")}.\n\nAvailable symbols: ${available.join(", ")}`
      );
    }

    const match = matches[0]; // use best (first) match
    const position = match.selectionRange.start;
    const line1 = position.line + 1; // 1-based for display
    const char1 = position.character + 1;

    // If no action requested, return the position + snippet
    if (!action) {
      const snippet = await readSourceSnippet(uri, position.line);
      return textResult(
        `Found ${symbolKindName(match.kind)} "${match.name}" at ${filePath}:${line1}:${char1}\n\n${snippet}`
      );
    }

    // Step 3: Execute follow-up action
    return this.executeAction(action, uri, position, filePath, line1, char1, match);
  }

  private async executeAction(
    action: string,
    uri: vscode.Uri,
    position: vscode.Position,
    filePath: string,
    line1: number,
    char1: number,
    match: { name: string; kind: vscode.SymbolKind }
  ): Promise<vscode.LanguageModelToolResult> {
    const label = `${filePath.replace(/^.*[\\/]/, "")}:${line1}:${char1}`;

    switch (action) {
      case "definition": {
        const results = await executeWithRetry(() =>
          vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>(
            "vscode.executeDefinitionProvider", uri, position
          )
        );
        if (!results?.length) return textResult(`No definition found for "${match.name}" at ${label}.`);
        const locs = resolveLocations(results);
        return textResult(`Definition of "${match.name}" (${locs.length} result(s)):\n\n${await formatLocations(locs)}`);
      }

      case "references": {
        const results = await executeWithRetry(() =>
          vscode.commands.executeCommand<vscode.Location[]>(
            "vscode.executeReferenceProvider", uri, position
          )
        );
        if (!results?.length) return textResult(`No references found for "${match.name}" at ${label}.`);
        const locs = resolveLocations(results);
        return textResult(`References to "${match.name}" (${locs.length} result(s)):\n\n${await formatLocations(locs)}`);
      }

      case "implementation": {
        const results = await executeWithRetry(() =>
          vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>(
            "vscode.executeImplementationProvider", uri, position
          )
        );
        if (!results?.length) return textResult(`No implementations found for "${match.name}" at ${label}.`);
        const locs = resolveLocations(results);
        return textResult(`Implementations of "${match.name}" (${locs.length} result(s)):\n\n${await formatLocations(locs)}`);
      }

      case "hover": {
        const results = await executeWithRetry(() =>
          vscode.commands.executeCommand<vscode.Hover[]>(
            "vscode.executeHoverProvider", uri, position
          )
        );
        if (!results?.length) return textResult(`No hover info for "${match.name}" at ${label}.`);
        const parts: string[] = [];
        for (const hover of results) {
          for (const content of hover.contents) {
            if (typeof content === "string") parts.push(content);
            else if (content instanceof vscode.MarkdownString) parts.push(content.value);
            else if ("language" in content && "value" in content) {
              parts.push(`\`\`\`${content.language}\n${content.value}\n\`\`\``);
            }
          }
        }
        return textResult(`Hover info for "${match.name}":\n\n${parts.join("\n\n")}`);
      }

      case "typeDefinition": {
        const results = await executeWithRetry(() =>
          vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>(
            "vscode.executeTypeDefinitionProvider", uri, position
          )
        );
        if (!results?.length) return textResult(`No type definition found for "${match.name}" at ${label}.`);
        const locs = resolveLocations(results);
        return textResult(`Type definition of "${match.name}" (${locs.length} result(s)):\n\n${await formatLocations(locs)}`);
      }

      case "callHierarchy_incoming":
      case "callHierarchy_outgoing": {
        const items = await executeWithRetry(() =>
          vscode.commands.executeCommand<vscode.CallHierarchyItem[]>(
            "vscode.prepareCallHierarchy", uri, position
          )
        );
        if (!items?.length) return textResult(`No call hierarchy for "${match.name}" at ${label}.`);
        const item = items[0];
        const isIncoming = action === "callHierarchy_incoming";
        const calls = await vscode.commands.executeCommand<
          (vscode.CallHierarchyIncomingCall | vscode.CallHierarchyOutgoingCall)[]
        >(isIncoming ? "vscode.provideIncomingCalls" : "vscode.provideOutgoingCalls", item);
        if (!calls?.length) return textResult(`No ${isIncoming ? "incoming" : "outgoing"} calls for "${match.name}".`);
        const lines: string[] = [`${isIncoming ? "Incoming" : "Outgoing"} calls for "${match.name}" (${calls.length}):`];
        for (const call of calls.slice(0, 20)) {
          const target = "from" in call ? call.from : call.to;
          const snippet = await readSourceSnippet(target.uri, target.selectionRange.start.line);
          lines.push(`\n${target.name} — ${target.uri.fsPath}:${target.selectionRange.start.line + 1}\n${snippet}`);
        }
        return textResult(lines.join("\n"));
      }

      case "typeHierarchy_supertypes":
      case "typeHierarchy_subtypes": {
        const items = await executeWithRetry(() =>
          vscode.commands.executeCommand<vscode.TypeHierarchyItem[]>(
            "vscode.prepareTypeHierarchy", uri, position
          )
        );
        if (!items?.length) return textResult(`No type hierarchy for "${match.name}" at ${label}.`);
        const item = items[0];
        const isSuper = action === "typeHierarchy_supertypes";
        const related = await vscode.commands.executeCommand<vscode.TypeHierarchyItem[]>(
          isSuper ? "vscode.provideSupertypes" : "vscode.provideSubtypes", item
        );
        if (!related?.length) return textResult(`No ${isSuper ? "supertypes" : "subtypes"} for "${match.name}".`);
        const lines: string[] = [`${isSuper ? "Supertypes" : "Subtypes"} of "${match.name}" (${related.length}):`];
        for (const r of related.slice(0, 20)) {
          const snippet = await readSourceSnippet(r.uri, r.selectionRange.start.line);
          lines.push(`\n${r.name} (${symbolKindName(r.kind)}) — ${r.uri.fsPath}:${r.selectionRange.start.line + 1}\n${snippet}`);
        }
        return textResult(lines.join("\n"));
      }

      default:
        return textResult(`Unknown action "${action}". Supported: definition, references, implementation, hover, typeDefinition, callHierarchy_incoming, callHierarchy_outgoing, typeHierarchy_subtypes, typeHierarchy_supertypes`);
    }
  }

  /** Recursively find symbols matching the given name (case-insensitive partial match). */
  private findMatching(
    symbols: (vscode.SymbolInformation | vscode.DocumentSymbol)[],
    name: string
  ): { name: string; kind: vscode.SymbolKind; selectionRange: vscode.Range }[] {
    const results: { name: string; kind: vscode.SymbolKind; selectionRange: vscode.Range }[] = [];
    const lower = name.toLowerCase();

    for (const sym of symbols) {
      if ("children" in sym) {
        const ds = sym as vscode.DocumentSymbol;
        if (ds.name.toLowerCase() === lower) {
          results.unshift({ name: ds.name, kind: ds.kind, selectionRange: ds.selectionRange });
        } else if (ds.name.toLowerCase().includes(lower)) {
          results.push({ name: ds.name, kind: ds.kind, selectionRange: ds.selectionRange });
        }
        results.push(...this.findMatching(ds.children, name));
      } else {
        const si = sym as vscode.SymbolInformation;
        const range = si.location.range;
        if (si.name.toLowerCase() === lower) {
          results.unshift({ name: si.name, kind: si.kind, selectionRange: range });
        } else if (si.name.toLowerCase().includes(lower)) {
          results.push({ name: si.name, kind: si.kind, selectionRange: range });
        }
      }
    }

    return results;
  }

  /** Get top-level symbol names for error hints. */
  private topLevelNames(
    symbols: (vscode.SymbolInformation | vscode.DocumentSymbol)[]
  ): string[] {
    return symbols.map((s) => ("children" in s ? (s as vscode.DocumentSymbol).name : (s as vscode.SymbolInformation).name));
  }
}
