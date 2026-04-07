# Flappy Preview

Локальный стенд для проверки файла `flappy.js` без WordPress.

## Запуск

```bash
go run ./cmd/flappy-preview
```

По умолчанию стенд откроется на `http://localhost:8091`.

Если нужен другой порт:

```bash
FLAPPY_PREVIEW_PORT=9000 go run ./cmd/flappy-preview
```

## Что умеет стенд

- грузит текущий файл `/flappy.js` из корня проекта;
- отдает локальные копии игровых ассетов;
- мокает `GET /wp-json/flappy/v1/best-score`;
- мокает `POST /wp-json/flappy/v1/save-score`;
- показывает popup через локальную заглушку `Fancybox`.

## Как пользоваться

1. Запусти сервер.
2. Открой `http://localhost:8091`.
3. Меняй `flappy.js`.
4. Обновляй страницу и проверяй игру.
5. Когда все ок, загружай обновленный `flappy.js` на сайт.

В верхней панели можно вручную выставить текущий `best_score`, чтобы проверить сценарий с `is_top1`.
