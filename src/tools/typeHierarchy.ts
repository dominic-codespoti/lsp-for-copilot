import * as vscode from "vscode";
import type { ITypeHierarchyInput } from "../types.js";
import {
  toUriAndPosition,
  positionLabel,
  executeWithRetry,
  readSourceSnippet,
  textResult,
} from "../utils/lsp.js";

export class TypeHierarchyTool
  implements vscode.LanguageModelTool<ITypeHierarchyInput>
{
  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<ITypeHierarchyInput>
  ) {
    const { filePath, line, character, direction } = options.input;
    return {
      invocationMessage: `Finding ${direction} at ${filePath}:${line}:${character}`,
    };
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<ITypeHierarchyInput>,
    _token: vscode.CancellationToken
  ): Promise<vscode.LanguageModelToolResult> {
    const { filePath, line, character, direction } = options.input;
    const { uri, position } = await toUriAndPosition(filePath, line, character);

    const items = await executeWithRetry(() =>
      vscode.commands.executeCommand<vscode.TypeHierarchyItem[]>(
        "vscode.prepareTypeHierarchy", uri, position
      )
    );

    if (!items?.length) {
      return textResult(
        `No type hierarchy available at ${positionLabel(filePath, line, character)}. Ensure the position points to a class, interface, or trait name.`
      );
    }

    const item = items[0];
    const parts: string[] = [
      `Type hierarchy for: ${item.name} (${item.kind}) at ${item.uri.fsPath}:${item.range.start.line + 1}`,
    ];

    if (direction === "supertypes" || direction === "both") {
      const supertypes = await vscode.commands.executeCommand<
        vscode.TypeHierarchyItem[]
      >("vscode.provideSupertypes", item);

      parts.push(`\n## Supertypes (${supertypes?.length ?? 0}):`);
      if (supertypes?.length) {
        for (const st of supertypes.slice(0, 20)) {
          const snippet = await readSourceSnippet(
            st.uri,
            st.selectionRange.start.line
          );
          parts.push(
            `\n${st.name} (${st.kind}) — ${st.uri.fsPath}:${st.selectionRange.start.line + 1}\n${snippet}`
          );
        }
      } else {
        parts.push("(none)");
      }
    }

    if (direction === "subtypes" || direction === "both") {
      const subtypes = await vscode.commands.executeCommand<
        vscode.TypeHierarchyItem[]
      >("vscode.provideSubtypes", item);

      parts.push(`\n## Subtypes (${subtypes?.length ?? 0}):`);
      if (subtypes?.length) {
        for (const sub of subtypes.slice(0, 20)) {
          const snippet = await readSourceSnippet(
            sub.uri,
            sub.selectionRange.start.line
          );
          parts.push(
            `\n${sub.name} (${sub.kind}) — ${sub.uri.fsPath}:${sub.selectionRange.start.line + 1}\n${snippet}`
          );
        }
      } else {
        parts.push("(none)");
      }
    }

    return textResult(parts.join("\n"));
  }
}
