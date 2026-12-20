# Project Instructions

## External Code Generation Workflow

- Perform normal development tasks according to the provided prompts and project requirements.
- Implement small and medium-sized code changes independently.
- When large source code files are provided externally, integrate them into the existing project.
- Make necessary adjustments to imports, types, dependencies, navigation, database integration and compatibility.
- Avoid regenerating externally provided code unnecessarily.
- Preserve approved UI, functionality and business logic unless explicitly instructed otherwise.
- Perform only necessary, targeted verification.
- Maintain high token efficiency and production-grade engineering standards.

## Engineering

- Maintain production-grade quality, simplicity, security, accessibility, performance and maintainability.
- Follow existing architecture, naming conventions and coding patterns.
- Reuse existing components, utilities, types and theme tokens.
- Avoid duplication, overengineering, unnecessary dependencies and abstractions.
- Keep changes minimal and strictly within task scope.
- Ask only when an important requirement cannot be resolved from existing code.

## Token Efficiency

- Minimize input, output and reasoning overhead without compromising correctness.
- Inspect only files relevant to the current task.
- Use targeted searches instead of scanning the entire repository.
- Read only necessary file sections when possible.
- Avoid repeatedly reading unchanged files.
- Do not inspect dependencies, generated files, caches, lockfiles or unrelated modules unless necessary.
- Do not output complete source files, large diffs or verbose explanations.
- Apply changes directly.
- Avoid redundant planning, progress updates and summaries.
- Do not create documentation unless requested.
- Do not perform unrelated refactoring.
- Avoid redundant tool calls and unnecessary research.
- Prefer targeted tests and lightweight validation over full test suites.
- Avoid full builds and comprehensive checks unless necessary.
- Do not repeat successful validations unless relevant changes require it.
- Limit terminal output to relevant results and errors.
- Stop once the requested task is completed and sufficiently verified.
- Never compromise production-grade quality, security, reliability, or data integrity for token efficiency.
## Verification

- Prefer lightweight, targeted verification.
- Run TypeScript checking once after implementation when applicable.
- Run only relevant existing tests when necessary.
- Do not run full test suites, builds, emulators or end-to-end tests unless required or requested.
- Do not generate unnecessary test files.
- Avoid repeated verification unless changes require it.
- Limit command output to relevant errors and results.
- Never claim unperformed verification.

## Reporting

Keep the final response concise:

- Changes made.
- Verification results.
- Blockers and pending integrations.
- Decisions requiring confirmation.

Do not repeat requirements or implementation details already evident in the code.