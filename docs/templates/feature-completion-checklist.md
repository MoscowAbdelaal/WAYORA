# Feature Completion Checklist (Definition of "Done")

A feature is NOT done when someone says it is "almost finished". A feature is Done only when this checklist is satisfied:

1. **Compilation**: Backend (`npm run build`) and Frontend (`npm run build`) compile with zero errors.
2. **Testing**: Automated unit tests pass (`npm test`).
3. **Validation**: All controller inputs use validated DTOs.
4. **Security**: Role guards and resource-level ownership checks are enforced.
5. **Swagger Documentation**: The endpoint is annotated with `@ApiOperation`, `@ApiResponse`, and `@ApiTags`.
6. **No Secrets**: No private credentials or live `.env` files are in Git.
7. **Pull Request**: Submitted targeting `develop`, reviewed and approved.
8. **AI Prompt Log**: Recorded in `AI.Prompts/<YourName>.txt` if AI assistance was utilized.

