# Container-default correction

- `Dockerfile`: image defaults are HOST=0.0.0.0 and AGENT_RUNTIME=api-key.
- `.ai/contracts/ch18-backend-portability.md`: distinguish native and container defaults before implementation.
- `server/README.md`: document the image defaults alongside unchanged native defaults.
- `smoke-container.py`: run the image without HOST or AGENT_RUNTIME overrides and assert their actual values inside the container.
- `outputs/`: new verbatim command stdout/stderr and exit records; earlier outputs remain unchanged.
- `excerpts/`: exact current source files, including the corrected Dockerfile.

Native `backendConfig` is unchanged: HOST=127.0.0.1 and AGENT_RUNTIME=local-cli.
This correction leaves the workflow and Angular run schema unchanged from commit 5355200.
