export function promptForItem(item, images) {
    const blocks = Array.isArray(item.prompt_blocks) ? item.prompt_blocks : [];
    const lines = [
        "You are answering one Chinese civil-service exam multiple-choice question.",
        "Use only the question text and local images supplied with this request.",
        "Do not search the web, inspect repositories, or look up the source paper.",
        "Return one valid option letter and keep the solution summary under 600 Chinese characters.",
        "",
    ];
    for (const block of blocks) {
        if (block.kind === "text" && typeof block.text === "string") {
            if (block.role !== "instruction") {
                lines.push(block.text);
            }
        }
        else if (block.kind === "image") {
            lines.push("[A question image is supplied as a local file.]");
        }
    }
    if (images.length > 0) {
        lines.push("", "Local image files:");
        for (const image of images) {
            lines.push(`- ${image.path}`);
        }
    }
    lines.push("", `Valid option letters: ${item.option_letters.join("")}`, 'Return only a JSON object: {"answer":"option letters","solution_summary":"short reasoning"}');
    return lines.join("\n");
}
//# sourceMappingURL=prompt.js.map