import * as vscode from "vscode";
import type { ICallHierarchyInput } from "../types.js";
import {
  toUriAndPosition,
  positionLabel,
  executeWithRetry,
  readSourceSnippet,
  textResult,
} from "../utils/lsp.js";

export class CallHierarchyTool
  implements vscode.LanguageModelTool<ICallHierarchyInput>
{
  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<ICallHierarchyInput>
  ) {
    const { filePath, line, character, direction } = options.input;
    return {
      invocationMessage: `Finding ${direction} calls at ${filePath}:${line}:${character}`,
    };
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<ICallHierarchyInput>,
    _token: vscode.CancellationToken
  ): Promise<vscode.LanguageModelToolResult> {
    const { filePath, line, character, direction } = options.input;
    const { uri, position } = await toUriAndPosition(filePath, line, character);

    const items = await executeWithRetry(() =>
      vscode.commands.executeCommand<vscode.CallHierarchyItem[]>(
        "vscode.prepareCallHierarchy", uri, position
      )
    );

    if (!items?.length) {
      return textResult(
        `No call hierarchy available at ${positionLabel(filePath, line, character)}. Ensure the position points to a function or method name.`
      );
    }

    const item = items[0];
    const parts: string[] = [
      `Call hierarchy for: ${item.name} (${item.kind}) at ${item.uri.fsPath}:${item.range.start.line + 1}`,
    ];

    if (direction === "incoming" || direction === "both") {
      const incoming = await vscode.commands.executeCommand<
        vscode.CallHierarchyIncomingCall[]
      >("vscode.provideIncomingCalls", item);

      parts.push(`\n## Incoming calls (${incoming?.length ?? 0}):`);
      if (incoming?.length) {
        for (const call of incoming.slice(0, 20)) {
          const from = call.from;
          const snippet = await readSourceSnippet(
            from.uri,
            from.selectionRange.start.line
          );
          parts.push(
            `\n${from.name} — ${from.uri.fsPath}:${from.selectionRange.start.line + 1}\n${snippet}`
          );
        }
        if (incoming.length > 20) {
          parts.push(`\n... and ${incoming.length - 20} more incoming calls`);
        }
      } else {
        parts.push("(none)");
      }
    }

    if (direction === "outgoing" || direction === "both") {
      const outgoing = await vscode.commands.executeCommand<
        vscode.CallHierarchyOutgoingCall[]
      >("vscode.provideOutgoingCalls", item);

      parts.push(`\n## Outgoing calls (${outgoing?.length ?? 0}):`);
      if (outgoing?.length) {
        for (const call of outgoing.slice(0, 20)) {
          const to = call.to;
          const snippet = await readSourceSnippet(
            to.uri,
            to.selectionRange.start.line
          );
          parts.push(
            `\n${to.name} — ${to.uri.fsPath}:${to.selectionRange.start.line + 1}\n${snippet}`
          );
        }
        if (outgoing.length > 20) {
          parts.push(`\n... and ${outgoing.length - 20} more outgoing calls`);
        }
      } else {
        parts.push("(none)");
      }
    }

    return textResult(parts.join("\n"));
  }
}
