# Code Style Guidelines

- Read `.ai/*.md` for topic-specific guides (styling, component standards, etc.) before making related changes.
- Keep functions and files small — split files once they grow past ~300 lines.

## Avoid deep nesting

- Avoid `if`/loop nesting — prefer early returns (exits/breaks) and smaller, focused functions over wrapping the remaining logic in nested blocks.
- Avoid `switch` statements with `break`s — prefer a dedicated function whose sole purpose is to run the switch block with `return` statements.
- Avoid commenting out code — remove it instead.
