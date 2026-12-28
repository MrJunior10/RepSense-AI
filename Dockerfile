FROM node:24-bookworm-slim AS ui
WORKDIR /work/frontend
COPY frontend/package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=10000 REPSENSE_ACCESS=demo REPSENSE_MODE=mock
WORKDIR /srv/backend
COPY backend/requirements.txt ./
RUN grep -vE '^(pytest|ruff|iniconfig|pluggy|Pygments)==' requirements.txt > runtime.txt \
    && python -m pip install --no-cache-dir --only-binary=:all: --no-deps -r runtime.txt \
    && python -m pip check \
    && useradd --no-create-home --uid 10001 --user-group repsense \
    && install -d -o repsense -g repsense -m 0700 /data
COPY backend/app/ app/
COPY backend/serve.py backend/package_academy.py ./
COPY --from=ui /work/frontend/dist /srv/frontend/dist
COPY --from=ui /work/frontend/src/planner/catalog.json /work/frontend/src/planner/library.json /srv/frontend/src/planner/
USER 10001:10001
RUN REPSENSE_HOST=build.invalid python -c "from app.hosted import create_service; create_service().ready()"
EXPOSE 10000
CMD ["python","serve.py"]
