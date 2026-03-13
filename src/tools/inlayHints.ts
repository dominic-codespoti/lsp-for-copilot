import * as vscode from "vscode";
import type { IDocumentInput } from "../types.js";
import { textResult } from "../utils/lsp.js";

const MAX_HINTS = 100;

function inlayHintKindName(kind: vscode.InlayHintKind | undefined): string {
  switch (kind) {
    case vscode.InlayHintKind.Type: return "Type";
    case vscode.InlayHintKind.Parameter: return "Parameter";
    default: return "Other";
  }
}

function labelToString(label: string | vscode.InlayHintLabelPart[]): string {
  if (typeof label === "string") return label;
  return label.map(part => part.value).join("");
}

export class InlayHintsTool
  implements vscode.LanguageModelTool<IDocumentInput>
{
  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<IDocumentInput>
  ) {
    return {
      invocationMessage: `Getting inlay hints for ${options.input.filePath}`,
    };
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<IDocumentInput>,
    _token: vscode.CancellationToken
  ): Promise<vscode.LanguageModelToolResult> {
    const uri = vscode.Uri.file(options.input.filePath);
    const doc = await vscode.workspace.openTextDocument(uri);

    // Request hints for the entire document
    const fullRange = new vscode.Range(0, 0, doc.lineCount - 1, doc.lineAt(doc.lineCount - 1).text.length);

    const hints = await vscode.commands.executeCommand<vscode.InlayHint[]>(
      "vscode.executeInlayHintProvider", uri, fullRange
    );

    if (!hints?.length) {
      return textResult(`No inlay hints found in ${options.input.filePath}. The language server may not support inlay hints, or there are no inferred types or parameter names to display.`);
    }

    // Sort by position
    const sorted = [...hints].sort((a, b) => {
      if (a.position.line !== b.position.line) return a.position.line - b.position.line;
      return a.position.character - b.position.character;
    });

    const capped = sorted.slice(0, MAX_HINTS);
    const lines: string[] = [];

    for (const hint of capped) {
      const line = hint.position.line + 1; // 1-based display
      const char = hint.position.character + 1;
      const kind = inlayHintKindName(hint.kind);
      const label = labelToString(hint.label);
      lines.push(`[${kind}] line ${line}:${char}  ${label}`);
    }

    let output = `Inlay hints (${sorted.length} total):\n\n${lines.join("\n")}`;
    if (sorted.length > MAX_HINTS) {
      output += `\n\n... and ${sorted.length - MAX_HINTS} more hints (truncated).`;
    }

    return textResult(output);
  }
}
