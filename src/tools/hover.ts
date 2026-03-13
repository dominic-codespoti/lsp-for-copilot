import * as vscode from "vscode";
import type { IPositionInput } from "../types.js";
import {
  toUriAndPosition,
  positionLabel,
  executeWithRetry,
  textResult,
} from "../utils/lsp.js";

export class HoverTool implements vscode.LanguageModelTool<IPositionInput> {
  async prepareInvocation(
    options: vscode.LanguageModelToolInvocationPrepareOptions<IPositionInput>
  ) {
    const { filePath, line, character } = options.input;
    return {
      invocationMessage: `Getting hover info at ${filePath}:${line}:${character}`,
    };
  }

  async invoke(
    options: vscode.LanguageModelToolInvocationOptions<IPositionInput>,
    _token: vscode.CancellationToken
  ): Promise<vscode.LanguageModelToolResult> {
    const { filePath, line, character } = options.input;
    const { uri, position } = await toUriAndPosition(filePath, line, character);

    const results = await executeWithRetry(() =>
      vscode.commands.executeCommand<vscode.Hover[]>(
        "vscode.executeHoverProvider", uri, position
      )
    );

    if (!results?.length) {
      return textResult(
        `No hover information at ${positionLabel(filePath, line, character)}. Ensure the position points to a symbol name.`
      );
    }

    const parts: string[] = [];
    for (const hover of results) {
      for (const content of hover.contents) {
        if (typeof content === "string") {
          parts.push(content);
        } else if (content instanceof vscode.MarkdownString) {
          parts.push(content.value);
        } else if ("language" in content && "value" in content) {
          parts.push(`\`\`\`${content.language}\n${content.value}\n\`\`\``);
        }
      }
    }

    if (!parts.length) {
      return textResult(
        `No hover information at ${positionLabel(filePath, line, character)}.`
      );
    }

    return textResult(`Hover information:\n\n${parts.join("\n\n")}`);
  }
}
