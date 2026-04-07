# Flappy Mirror

Локальное зеркало главной страницы `https://logomachine-school.ru/` с подменой только одного файла:

- боевой сайт, стили, верстка, формы и остальной JS идут с прода;
- локально подменяется только `flappy.js` из этого репозитория.

## Запуск

```bash
cd /home/sergey/Projects/LogoMachine/FlapyLM
go run ./cmd/flappy-mirror
```

По умолчанию зеркало доступно на:

```text
http://localhost:8092
```

Если нужен другой порт:

```bash
FLAPPY_MIRROR_PORT=9002 go run ./cmd/flappy-mirror
```

## Как это работает

Локальный сервер проксирует главную страницу и все запросы на:

```text
https://logomachine-school.ru
```

Но в HTML автоматически переписывает подключение:

```text
https://logomachine-school.ru/wp-content/themes/lm/assets/js/flappy.js
```

на локальный файл:

```text
/__local/flappy.js
```

То есть при редактировании `flappy.js` ты тестируешь именно его, но внутри текущей живой страницы сайта.

## Проверка

Служебный health-check:

```text
http://localhost:8092/__mirror/health
```
