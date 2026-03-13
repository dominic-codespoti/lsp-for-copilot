import * as vscode from "vscode";
import type { IDocumentInput } from "../types.js";
import { symbolKindName, textResult } from "../utils/lsp.js";

const MAX_SYMBOLS = 100;

export class DocumentSymbolsTool
  implements vscode.LanguageModelTool<IDocumentInput>
{
  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<IDocumentInput>
  ) {
    return {
      invocationMessage: `Listing symbols in ${options.input.filePath}`,
    };
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<IDocumentInput>,
    _token: vscode.CancellationToken
  ): Promise<vscode.LanguageModelToolResult> {
    const uri = vscode.Uri.file(options.input.filePath);
    // Ensure the document is open so the LSP server has it loaded
    await vscode.workspace.openTextDocument(uri);

    const results = await vscode.commands.executeCommand<
      (vscode.SymbolInformation | vscode.DocumentSymbol)[]
    >("vscode.executeDocumentSymbolProvider", uri);

    if (!results?.length) {
      return textResult("No symbols found in this document.");
    }

    const lines: string[] = [];
    this.flattenSymbols(results, lines, 0);

    const total = lines.length;
    const capped = lines.slice(0, MAX_SYMBOLS);
    let output = `Document symbols (${total} total):\n\n${capped.join("\n")}`;
    if (total > MAX_SYMBOLS) {
      output += `\n\n... and ${total - MAX_SYMBOLS} more symbols (truncated). Use a more specific tool or narrow your search.`;
    }

    return textResult(output);
  }

  private flattenSymbols(
    symbols: (vscode.SymbolInformation | vscode.DocumentSymbol)[],
    lines: string[],
    depth: number
  ): void {
    for (const sym of symbols) {
      const indent = "  ".repeat(depth);
      if ("children" in sym) {
        // DocumentSymbol
        const ds = sym as vscode.DocumentSymbol;
        const line = ds.range.start.line + 1; // 1-based display
        lines.push(
          `${indent}${symbolKindName(ds.kind)} ${ds.name}${ds.detail ? ` — ${ds.detail}` : ""} (line ${line})`
        );
        if (ds.children.length) {
          this.flattenSymbols(ds.children, lines, depth + 1);
        }
      } else {
        // SymbolInformation
        const si = sym as vscode.SymbolInformation;
        const line = si.location.range.start.line + 1; // 1-based display
        lines.push(
          `${indent}${symbolKindName(si.kind)} ${si.name}${si.containerName ? ` (in ${si.containerName})` : ""} (line ${line})`
        );
      }
    }
  }
}
