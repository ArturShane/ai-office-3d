/* AI-ОФИС 3D — English UI layer (partial). Toggle: #langBtn (RU/EN). */
(function () {
  'use strict';
  var DICT = {
    'Офис': 'Office', 'Пространство': 'Space', 'Продажи': 'Sales', 'Кабинет': 'Account', 'Главное меню': 'Menu', 'Город': 'City', 'Планета': 'Planet', 'CRM': 'CRM', 'Входящие': 'Inbox', 'Справка': 'Help', 'Документы': 'Docs', 'Команда': 'Team', 'Задачи': 'Tasks', 'Отчёты': 'Reports', 'Пульс': 'Pulse',
    'Профиль': 'Profile', 'Документы': 'Docs', 'Админ': 'Admin',
    'Модель': 'Model', 'Выйти': 'Log out', 'Войти': 'Log in', 'Создать аккаунт': 'Create account',
    'Продолжить как гость': 'Continue as guest', 'QR-код': 'QR code', 'Телефон': 'Phone',
    'Логин и пароль': 'Login & password', 'Обновить QR-код': 'Refresh QR code',
    'Обзор': 'Overview', 'Набережная': 'Embankment', 'Парк': 'Park', 'Восток': 'East', 'Сверху': 'Top',
    'Тур': 'Tour', 'Дождь': 'Rain', 'Снег': 'Snow', 'Авто': 'Auto', 'Звук': 'Sound', 'Снимок': 'Snapshot',
    'Видео': 'Video', 'Вопросы': 'Questions', 'Киоск': 'Kiosk', 'Салют': 'Fireworks', 'Прогулка': 'Walk',
    'Сценарий': 'Scenario', 'Опрос': 'Poll', 'Логотип': 'Logo', 'Панорама 360°': '360° panorama',
    'QR для гостей': 'Guest QR', 'День': 'Day', 'Золотой час': 'Golden hour', 'Сумерки': 'Dusk', 'Ночь': 'Night',
    'Задать вопрос': 'Ask a question', 'Остановить': 'Stop', 'Очистить': 'Clear', 'Скрыть': 'Hide',
    'Обновить': 'Refresh', 'Отправить': 'Send', 'Отмена': 'Cancel', 'Понятно, начать': 'Got it, start',
    'Что на ПК': 'What is on PC', 'Ночная смена': 'Night shift', 'Пиксель': 'Pixel', 'Дизайн': 'Design',
    'Смотреть': 'Watch', 'Стоп': 'Stop', 'Сброс': 'Reset', 'Запустить': 'Start',
    'По часам': 'By clock', 'Сезон: лето': 'Season: summer', 'Сезон: осень': 'Season: autumn', 'Сезон: зима': 'Season: winter',
    'Качество: высокое': 'Quality: high', 'Качество: среднее': 'Quality: medium', 'Качество: низкое': 'Quality: low',
    'Опрос для зрителей': 'Audience poll', 'Вопросы от зрителей': 'Audience questions', 'С чего начать': 'Getting started',
    'Гости по QR-коду': 'Guests via QR', 'Офис 3D агентов': 'Office 3D agents', 'AI-офис 3D': 'AI Office 3D',

    "AI-ОФИС": "AI OFFICE",
    "1 офис · до 3 агентов": "1 office · up to 3 agents",
    "Код для приложения Guard:": "Code for Guard app:",
    "Открыть Telegram и подтвердить": "Open Telegram and confirm",
    "Войти по коду из Telegram": "Log in with Telegram code",
    "Логин (email или телефон)": "Login (email or phone)",
    "Отправить код в Telegram": "Send code to Telegram",
    "Код из Telegram — 6 символов (заглавные буквы и цифры)": "Telegram code — 6 characters (uppercase letters and digits)",
    "Войти по коду": "Log in with code",
    "Подтвердить на телефоне (демо)": "Confirm on phone (demo)",
    "Номер телефона": "Phone number",
    "Получить push-уведомление": "Get push notification",
    "🔔 Push-уведомление на телефон": "🔔 Push notification to phone",
    "Подтвердите вход в AI-офис 3D.": "Confirm your sign-in to AI Office 3D.",
    "Код:": "Code:",
    "Подтвердить вход": "Confirm sign-in",
    "Открыть телефонную страницу": "Open phone page",
    "Если телефон не под рукой — войдите по логину и паролю.": "If your phone is not handy, sign in with login and password.",
    "Как вас зовут": "Your name",
    "Код приглашения (необязательно)": "Invite code (optional)",
    "Пароль": "Password",
    "Принимаю": "I accept",
    "оферту": "offer",
    "соглашение": "agreement",
    "политику конфиденциальности": "privacy policy",
    "Введите 6-значный код из приложения-аутентификатора или резервный код.": "Enter the 6-digit code from your authenticator app or a recovery code.",
    "Подтвердить код": "Confirm code",
    "Нет аккаунта?": "No account?",
    "Регистрация": "Register",
    "Личный кабинет": "Customer portal",
    "Оферта": "Offer",
    "Конфиденциальность": "Privacy",
    "Реквизиты": "Details",
    "Команда ИИ-агентов": "AI agent team",
    "в 3D-офисе.": "in a 3D office.",
    "Ставите задачу — агенты разбирают её на шаги и выполняют": "Set a task — agents break it into steps and execute it",
    "Можно писать каждому агенту напрямую, если нужно уточнить детали": "Message any agent directly to clarify details",
    "Все работают в живой 3D-комнате: видно, кто чем занят": "Everyone works in a live 3D room: see who is doing what",
    "Доступно до 3 агентов и один офис": "Up to 3 agents and one office",
    "Внутри: офис, кухня и лаунж, настройка дизайна под себя, чаты с каждым агентом, CRM, документы и входящие сообщения.": "Inside: office, kitchen and lounge, custom design, chats with every agent, CRM, documents and incoming messages.",
    "you@company.ru или +7 999 123-45-67": "you@company.ru or +7 999 123-45-67",
    "Имя": "Name",
    "Например, A1B2C3D4": "e.g. A1B2C3D4",
    "Минимум 8 символов": "At least 8 characters",
    "Показать пароль": "Show password",
    "Скрыть пароль": "Hide password",
    "Введите символы с картинки": "Enter the characters from the image",
    "Код с картинки": "Image code",
    "Другая картинка": "Another image",
    "6 цифр или резервный код": "6 digits or recovery code",
    "Время на вход": "Time to sign in",
    "Код из Telegram": "Telegram code",
    "Время действия кода из Telegram": "Telegram code validity time",
    "Символ 1": "Character 1",
    "Символ 2": "Character 2",
    "Символ 3": "Character 3",
    "Символ 4": "Character 4",
    "Символ 5": "Character 5",
    "Символ 6": "Character 6",
    "Неверный код с картинки. Обновите картинку и попробуйте снова.": "Incorrect image code. Refresh the image and try again.",
    "Неверный логин или пароль": "Invalid login or password",
    "Слишком много попыток входа, подождите 10 минут": "Too many sign-in attempts, please wait 10 minutes",
    "Укажите email или телефон": "Enter your email or phone",
    "Пароль короче 8 символов": "Password is shorter than 8 characters",
    "Такой email уже зарегистрирован": "This email is already registered",
    "Такой телефон уже зарегистрирован": "This phone is already registered",
    "Нет связи с сервером": "No connection to the server",
    "Не удалось зарегистрироваться. Проверьте, что сервер запущен.": "Registration failed. Check that the server is running.",
    "Введите код 2FA": "Enter the 2FA code",
    "Запрос 2FA истёк — войдите заново": "The 2FA request expired — sign in again",
    "Неверный код 2FA": "Invalid 2FA code",
    "Код отправлен. Введите его ниже.": "Code sent. Enter it below.",
    "Код из письма / сообщения": "Code from email / message",
    "Получить код входа": "Get sign-in code",
    "Войти": "Log in",
    "Отмена": "Cancel",
    "Профиль": "Profile",
    "Модель": "Model",
    "Выйти": "Log out",
    "Город": "City",
    "Офис": "Office",
    "Компания": "Company",
    "Город: ваш офис-башня": "City: your office tower",
    "Город целиком: 10 офисов-башен, у каждой — до 8 агентов и свой тим-лид": "City: your office tower",
    "1/5 · Город: 10 офисов-башен, в каждом до 8 агентов и свой тим-лид": "1/5 · City: your office tower",
    "Здравствуйте! Это AI-офис 3D.": "Hello! This is AI Office 3D."
,

    "Switch language / Сменить язык": "Switch language",
    "Все сотрудники": "All employees",
    "Все чаты": "All chats",
    "Отделы": "Departments",
    "Достигнут лимит отделов на тарифе": "Department limit reached for your plan",
    "✕ Закрыть окно": "✕ Close window",
    "агент работает…": "agent is working…",
    "агентов в команде:": "agents in the team:",
    "⌨ у стола = работает · 🚶 двигается = свободен": "⌨ at desk = working · 🚶 moving = free",
    "Эволюция": "Evolution",
    "Эволюция · 3 агента": "Evolution · 3 agents",
    "гуляет": "walking",
    "Дизайн офиса": "Office design",
    "Тема, свет и люди": "Theme, light and people",
    "Расположение офисов": "Office layout",
    "Здание: этажи": "Building: floors",
    "Офисы рядом": "Offices side by side",
    "Каждый новый отдел — этаж выше. Выбор офиса в панели открывает его этаж.": "Each new department is a floor higher. Selecting an office in the panel opens its floor.",
    "Версия офиса": "Office version",
    "Современный офис": "Modern office",
    "Классический офис": "Classic office",
    "Классический — исходный офис. Переключение в любой момент.": "Classic is the original office. Switch anytime.",
    "Тема интерьера": "Interior theme",
    "Тёплая классика": "Warm classic",
    "Ночной офис": "Night office",
    "Лофт-бетон": "Loft concrete",
    "Пастель": "Pastel",
    "Киберпанк": "Cyberpunk",
    "Цвета": "Colors",
    "Стены": "Walls",
    "Дерево мебели": "Furniture wood",
    "Диван и кресла": "Sofa and armchairs",
    "Оттенок пола": "Floor shade",
    "Фон сцены": "Scene background",
    "Свет": "Light",
    "Яркость": "Brightness",
    "Тепло света": "Light warmth",
    "Лампы": "Lamps",
    "Агенты": "Agents",
    "Сбросить оформление": "Reset design",
    "Готово": "Done",
    "Кухня": "Kitchen",
    "Лаунж": "Lounge",
    "⏸ Пауза": "⏸ Pause",
    "Подписи": "Labels",
    "🎨 Дизайн": "🎨 Design",
    "ЛКМ — вращать · колесо — масштаб · нижняя панель — переключение комнат": "LMB rotate · wheel zoom · bottom panel switches rooms",
    "Конкуренты": "Competitors",
    "Проверить сайт": "Check website",
    "КП": "Proposal",
    "Сводка": "Summary",
    "Ответы формирует подключённая модель через локальный сервер. Без сервера — демо-шаблоны.": "Answers are generated by the connected model via the local server. Without a server — demo templates.",
    "Личные данные": "Personal data",
    "Роль": "Role",
    "Цвет аватара": "Avatar color",
    "Сохранить профиль": "Save profile",
    "Рабочее место": "Workplace",
    "Офис по умолчанию": "Default office",
    "Размер команды": "Team size",
    "Офисы сохраняются в вашем аккаунте.": "Offices are saved in your account.",
    "Проверяю подключение…": "Checking connection…",
    "Настроить модель": "Configure model",
    "Двухфакторная защита (2FA)": "Two-factor authentication (2FA)",
    "Проверяю…": "Checking…",
    "Включить 2FA": "Enable 2FA",
    "Отключить 2FA": "Disable 2FA",
    "Одноразовые 6-значные коды из Google Authenticator, Aegis, 1Password или аналога. После включения при входе по паролю потребуется код.": "One-time 6-digit codes from Google Authenticator, Aegis, 1Password or similar. Once enabled, sign-in by password requires a code.",
    "Telegram Guard — вход по QR": "Telegram Guard — QR sign-in",
    "Подключить Telegram Guard": "Connect Telegram Guard",
    "Открыть Telegram-бота": "Open Telegram bot",
    "Нажмите ссылку — откроется бот; после Start привязка произойдёт автоматически. Или отсканируйте QR в окне подключения.": "Click the link to open the bot; after Start, linking happens automatically. Or scan the QR in the connection window.",
    "AI-Офис Guard — приложение для телефона": "AI Office Guard — phone app",
    "Отдельное приложение PWA Guard больше не нужно: откройте на телефоне": "A separate PWA Guard app is no longer needed: open on your phone",
    "и добавьте страницу на экран «Домой» (Safari → «Поделиться» → «На экран „Домой“»). В приложении есть сканер QR для входа на ПК, подтверждение входа и вкладка «ПК».": "and add the page to the Home Screen (Safari → Share → Add to Home Screen). The app has a PC sign-in QR scanner, sign-in confirmation and a “PC” tab.",
    "Обратная связь": "Feedback",
    "Что ещё хотелось бы видеть в AI-Офис 3D? Напишите — сообщение придёт владельцу.": "What else would you like to see in AI Office 3D? Write to us — the message goes to the owner.",
    "Данные и аккаунт": "Data and account",
    "Сбросить оформление и офисы": "Reset design and offices",
    "Выйти из аккаунта": "Log out",
    "1. Пользовательское соглашение": "1. User agreement",
    "2. Политика конфиденциальности": "2. Privacy policy",
    "3. Согласие на обработку персональных данных (152-ФЗ)": "3. Consent to personal data processing (152-FZ)",
    "4. Условия доступа": "4. Access terms",
    "5. Приглашения": "5. Invitations",
    "6. Политика использования cookie": "6. Cookie policy",
    "7. Политика безопасности и обработки инцидентов": "7. Security and incident response policy",
    "8. Реквизиты и контакты": "8. Company details and contacts",
    "Напишите, что нужно сделать, — сотрудники сделают это сами. Браузер можно закрыть: работа продолжится на сервере.": "Describe what needs to be done — the agents will do it. You can close the browser: work continues on the server.",
    "Как это работает — простыми словами": "How it works — in simple terms",
    "Вы пишете задание.": "You write a task.",
    "Например: «Собери цены конкурентов и сделай отчёт».": "For example: “Collect competitor prices and make a report”.",
    "Агент сам решает, что делать.": "The agent decides what to do.",
    "Разбивает задание на шаги и выполняет их: ищет информацию, читает сайты, готовит отчёт.": "Breaks the task into steps and executes them: searches for information, reads websites, prepares a report.",
    "Опасные действия — с вашего разрешения.": "Risky actions require your permission.",
    "Например, отправить письмо клиенту агент сможет только после кнопки «Разрешить».": "For example, the agent can send an email to a client only after you press “Allow”.",
    "Результат появляется в карточке задания.": "The result appears in the task card.",
    "Там видно, что сделано, и готовый отчёт.": "There you see what was done and the finished report.",
    "Агент": "Agent",
    "виртуальный сотрудник отдела. У каждого своя инструкция и свои разрешения.": "a virtual department employee. Each has its own instructions and permissions.",
    "Шаг": "Step",
    "одно действие агента: поиск, чтение, подготовка письма.": "one agent action: search, reading, drafting an email.",
    "Разрешение": "Permission",
    "кнопка «Разрешить» для действий, которые выходят наружу: письма, публикации, оплата.": "the “Allow” button for external actions: emails, publications, payments.",
    "Токены": "Tokens",
    "«топливо» для ИИ. Лимит защищает от неожиданных расходов: кончился — агент остановится.": "“fuel” for AI. The limit protects from unexpected costs: when exhausted, the agent stops.",
    "Автоматическое задание": "Automatic task",
    "Это ваш AI-офис": "This is your AI office",
    "Слева — команда: агенты, их активность и чаты. Нажмите на сотрудника или на его компьютер, чтобы открыть чат или посмотреть, чем он занят.": "On the left is your team: agents, their activity and chats. Click an employee or their computer to open a chat or see what they are doing.",
    "Команда и задачи": "Team and tasks",
    "В меню «Команда» — сотрудники, задачи и отчёты. Опишите задачу — агенты выполнят её по шагам.": "In the “Team” menu — employees, tasks and reports. Describe a task — agents will execute it step by step.",
    "Продажи и клиенты": "Sales and clients",
    "CRM, входящие и документы. В демо-версии база чистая — здесь будут только ваши клиенты, заказы и сообщения.": "CRM, inbox and documents. In the demo the database is clean — only your clients, orders and messages will appear here.",
    "CRM, входящие сообщения и документы. Все обращения клиентов из Telegram, чата на сайте и почты попадают сюда.": "CRM, incoming messages and documents. All client requests from Telegram, the website chat and email land here.",
    "Управление офисом": "Office controls",
    "Переключайте комнаты, ставьте паузу, включайте подписи и меняйте дизайн. Нажмите на экран компьютера в 3D — откроется окно агента.": "Switch rooms, pause, enable labels and change the design. Click a computer screen in 3D to open the agent window.",
    "Кабинет, Telegram и обратная связь": "Account, Telegram and feedback",
    "В профиле — Telegram Guard, размер команды, а также «Обратная связь»: напишите, что ещё хотелось бы видеть в проекте.": "In your profile: Telegram Guard, team size, and “Feedback”: tell us what else you would like to see.",
    "Вам доступны до 3 агентов, один офис, Telegram Guard и все основные функции.": "You get up to 3 agents, one office, Telegram Guard and all core features.",
    "Пользовательское соглашение": "User agreement",
    "Политика конфиденциальности": "Privacy policy",
    "Согласие на обработку персональных данных": "Consent to personal data processing",
    "Условия доступа": "Access terms",
    "Приглашения": "Invitations",
    "Политика использования cookie": "Cookie policy",
    "Политика безопасности и обработки инцидентов": "Security and incident response policy",
    "Реквизиты и контакты": "Company details and contacts"
,

    "⌨ работают": "⌨ working",
    "🚶 свободны": "🚶 free",
    "Алиса Л.": "Alice L.",
    "Егор Л.": "Egor L.",
    "Соня Л.": "Sonya L.",
    "🧑‍💼 Алиса Л.": "🧑‍💼 Alice L.",
    "архитектура и технические решения · Эволюция": "architecture and technical decisions · Evolution",
    "Привет. Я Алиса Л. — архитектура и технические решения. Чем помочь?": "Hi, I am Alice L. — architecture and technical decisions. How can I help?",
    "задание, которое создаётся само по расписанию: например, каждое утро в 9:00.": "a task that is created automatically on a schedule: for example, every morning at 9:00.",
    "Память": "Memory",
    "короткие записи о прошлых заданиях. Помогают агенту не начинать с нуля.": "short notes about past tasks. They help the agent not start from scratch.",
    "Новое задание": "New task",
    "Что сделать — коротко": "What to do — short",
    "Что должно получиться": "What the result should be",
    "Чем понятнее результат, тем точнее агент его сделает.": "The clearer the result, the more accurately the agent will do it.",
    "Ссылки на сайты — по желанию": "Website links — optional",
    "Если поиск не работает, вставьте сайты конкурентов — агент прочитает их и сравнит.": "If search does not work, paste competitor websites — the agent will read and compare them.",
    "Ссылки не добавлены — агент попробует поиск в интернете.": "No links added — the agent will try searching the internet.",
    "Кто будет делать": "Who will do it",
    "Юристы": "Legal",
    "Разработка": "Development",
    "Маркетинг": "Marketing",
    "Финансы": "Finance",
    "Штаб": "HQ",
    "Дать задание": "Assign task",
    "Ваши задания": "Your tasks",
    "Загружаем…": "Loading…",
    "Настройка сотрудника": "Employee settings",
    "Кто это": "Who is it",
    "Как его зовут": "What is their name",
    "Как он должен работать": "How they should work",
    "Это инструкция, как будто вы объясняете новому сотруднику.": "This is an instruction, as if you were explaining to a new employee.",
    "Что ему разрешено": "What they are allowed to do",
    "Искать в интернете": "Search the internet",
    "Открывать сайты по ссылке": "Open websites by link",
    "Готовить отчёты": "Prepare reports",
    "Читать прошлые отчёты": "Read past reports",
    "Обращаться к другим сервисам": "Call other services",
    "Писать письма": "Write emails",
    "Самостоятельность": "Autonomy",
    "Простая — делает по шагам": "Simple — follows steps",
    "Умная — сам планирует": "Smart — plans itself",
    "Спрашивать разрешение": "Ask permission",
    "Только на опасные действия": "Only for risky actions",
    "Всегда": "Always",
    "Никогда": "Never",
    "Сохранить настройки": "Save settings",
    "Проверить поиск в интернете": "Test web search",
    "Проверить ссылку": "Test link",
    "Что агенты запомнили о прошлых заданиях. Эти записи помогают им в следующий раз.": "What agents remember about past tasks. These notes help them next time.",
    "Забыть всё": "Forget everything",
    "Автоматические задания": "Automatic tasks",
    "Задание будет создаваться само: по расписанию или через равные промежутки времени.": "The task will be created automatically: on a schedule or at fixed intervals.",
    "Название": "Name",
    "Когда запускать": "When to run",
    "Через равные промежутки": "At fixed intervals",
    "Каждый день в определённое время": "Every day at a specific time",
    "Как часто (в минутах)": "How often (minutes)",
    "60 — раз в час, 1440 — раз в день.": "60 — once an hour, 1440 — once a day.",
    "Во сколько": "What time",
    "Что делать": "What to do",
    "Часовой пояс": "Time zone",
    "Москва (UTC+3)": "Moscow (UTC+3)",
    "Калининград (UTC+2)": "Kaliningrad (UTC+2)",
    "Екатеринбург (UTC+5)": "Yekaterinburg (UTC+5)",
    "Новосибирск (UTC+7)": "Novosibirsk (UTC+7)",
    "Владивосток (UTC+10)": "Vladivostok (UTC+10)",
    "Если поиск не работает, вставьте сайты — агент прочитает их при каждом запуске.": "If search does not work, paste websites — the agent will read them on every run.",
    "Создать автоматическое задание": "Create automatic task",
    "Все готовые отчёты агентов в одном месте — открывайте и читайте прямо здесь, без папок и файлов.": "All finished agent reports in one place — open and read them right here, without folders or files.",
    "Загружаем отчёты…": "Loading reports…"
,

    "Соглашение регулирует доступ к сервису AI-офис 3D и порядок использования его функций. Пользователь подтверждает, что достиг 18 лет и действует от своего имени. Запрещено использовать сервис для противоправных действий, рассылки спама, обхода ограничений доступа и попыток взлома. Администрация вправе приостановить доступ при нарушении условий. Сервис предоставляется «как есть», без гарантии бесперебойной работы.": "This agreement governs access to AI Office 3D and the use of its features. The user confirms they are at least 18 years old and act on their own behalf. It is forbidden to use the service for unlawful actions, spam, bypassing access restrictions or hacking attempts. The administration may suspend access if these terms are violated. The service is provided “as is”, without guarantees of uninterrupted operation.",
    "Мы собираем: email, имя, роль в команде, хеш пароля, дату регистрации, IP-адрес, страну, тип браузера и историю действий в интерфейсе. Данные используются для работы аккаунта, аналитики и безопасности. Мы не продаём данные третьим лицам. Передача возможна только по требованию закона. Срок хранения — пока существует аккаунт плюс 12 месяцев. Пользователь вправе запросить удаление своих данных.": "We collect: email, name, team role, password hash, registration date, IP address, country, browser type and interface activity history. The data is used for account operation, analytics and security. We do not sell data to third parties. Transfer is possible only as required by law. The retention period is the account lifetime plus 12 months. The user may request deletion of their data.",
    "Регистрируясь, пользователь даёт согласие на обработку персональных данных: сбор, запись, систематизацию, хранение, уточнение, использование и удаление. Цель — предоставление доступа к сервису. Обработка ведётся с использованием средств автоматизации. Согласие действует до отзыва; отзыв направляется на контактный email и влечёт удаление аккаунта.": "By registering, the user consents to personal data processing: collection, recording, systematization, storage, clarification, use and deletion. The purpose is to provide access to the service. Processing is automated. Consent remains valid until withdrawal; withdrawal is sent to the contact email and results in account deletion.",
    "Условия и стоимость доступа (если применимо) согласуются индивидуально.": "Access terms and cost (if applicable) are agreed individually.",
    "Приглашение — необязательный способ регистрации. Администратор создаёт персональную ссылку-приглашение; она действует ограниченное время и используется один раз. Не передавайте ссылку посторонним; при утечке сообщите администратору для отзыва.": "An invitation is an optional registration method. A personal invitation link is created; it is valid for a limited time and can be used once. Do not share the link; if it leaks, report it so it can be revoked.",
    "Сервис использует технические cookie и localStorage для хранения сессии, выбранной темы и настроек офиса. Аналитические cookie помогают понимать, какие функции востребованы. Отключить cookie можно в настройках браузера, но часть функций станет недоступна.": "The service uses technical cookies and localStorage to store the session, chosen theme and office settings. Analytics cookies help understand which features are in demand. Cookies can be disabled in browser settings, but some features will become unavailable.",
    "Пароли хранятся в виде хешей, доступ к данным ограничен ролями, служебные файлы базы не отдаются через веб-сервер. При инциденте доступ блокируется, пользователи уведомляются в течение 72 часов, проводится разбор причин. Резервные копии хранятся отдельно от рабочей базы.": "Passwords are stored as hashes, data access is restricted by roles, and database service files are not served over the web server. In case of an incident, access is blocked, users are notified within 72 hours, and the causes are investigated. Backups are stored separately from the production database."
,

    "Лиза Т.": "Liza T.",
    "Павел Т.": "Pavel T.",
    "Ольга Т.": "Olga T.",
    "👩‍🔬 Лиза Т.": "👩‍🔬 Liza T.",
    "👨‍💼 Павел Т.": "👨‍💼 Pavel T.",
    "👩‍💼 Ольга Т.": "👩‍💼 Olga T.",
    "Основной офис": "Main office",
    "гуляет": "walking",
    "гуляет по офису": "walking around the office",
    "наливает чай": "pouring tea",
    "спорит о архитектуре": "arguing about architecture",
    "идёт за кофе": "getting coffee",
    "архитектура и технические решения": "architecture and technical decisions",
    "Задач пока нет. Поставьте первую — агенты возьмут её в работу.": "No tasks yet. Set the first one — agents will pick it up.",
    "Память пока пуста — она заполнится после выполненных задач.": "Memory is empty — it will fill up after completed tasks.",
    "Автоматизаций пока нет. Создайте первую — например, ежедневный дайджест.": "No automations yet. Create the first one — for example, a daily digest.",
    "Пока нет готовых отчётов. Дайте задание — и он появится здесь.": "No finished reports yet. Give a task — it will appear here.",
    "Найти отчёт по названию или заданию…": "Search reports by title or task…",
    "Торговля": "Sales",
    "Клиенты, сделки и товары — продажи в одном месте": "Clients, deals and products — sales in one place",
    "＋ Клиент": "＋ Client",
    "＋ Сделка": "＋ Deal",
    "＋ Товар": "＋ Product",
    "⇪ Импорт / Экспорт": "⇪ Import / Export",
    "Сделки": "Deals",
    "Клиенты": "Clients",
    "Товары": "Products",
    "Сделок пока нет. Нажмите «＋ Сделка», чтобы создать первый заказ.": "No deals yet. Click “＋ Deal” to create the first order.",
    "Клиентов пока нет. Нажмите «＋ Клиент».": "No clients yet. Click “＋ Client”.",
    "Товаров пока нет. Нажмите «＋ Товар», чтобы добавить номенклатуру.": "No products yet. Click “＋ Product” to add an item.",
    "Все сообщения от клиентов — в одном окне. Привяжите их к клиенту и сделке.": "All client messages in one window. Link them to a client and a deal.",
    "Сообщений пока нет. Подключите Telegram-бота или добавьте письмо вручную / через вебхук.": "No messages yet. Connect a Telegram bot or add a letter manually / via webhook.",
    "Выберите сообщение слева": "Select a message on the left",
    "КП, счета, договоры и накладные — по данным клиента и сделки": "Quotes, invoices, contracts and delivery notes — based on client and deal data",
    "＋ Создать документ": "＋ Create document",
    "Реквизиты компании": "Company details",
    "Документов пока нет. Нажмите «＋ Создать документ» — КП, счёт, договор или накладная соберутся из сделки автоматически.": "No documents yet. Click “＋ Create document” — a quote, invoice, contract or delivery note will be generated from the deal automatically.",
    "Роль: пользователь": "Role: user",
    "Демо-версия: 1 офис, до 3 агентов, без тим-лида.": "Demo version: 1 office, up to 3 agents, no team lead.",
    "Сервер работает, но ключ не задан.": "The server is running, but no API key is set.",
    "2FA выключена. Включите, чтобы защитить вход по паролю.": "2FA is off. Enable it to protect password sign-in.",
    "Не подключён. Нажмите «Открыть Telegram-бота» — привязка произойдёт автоматически после Start.": "Not connected. Click “Open Telegram bot” — linking happens automatically after Start.",
    "Новый отдел": "New department",
    "Удалить офис": "Delete office",
    "Нужен API-ключ": "API key required",
    "Свернуть панель": "Collapse panel",
    "Закрыть": "Close",
    "Сменить планировку этажа": "Change floor layout",
    "Настроить агентов": "Configure agents",
    "Озвучивать ответы агентов": "Speak agent replies",
    "Голосовое сообщение": "Voice message",
    "Написать сообщение...": "Write a message...",
    "Как к вам обращаться": "Your name",
    "Например, продакт-менеджер": "e.g. product manager",
    "Свой цвет": "Custom color",
    "Ваши пожелания и идеи…": "Your wishes and ideas…",
    "Например: конкурентный анализ": "e.g. competitor analysis",
    "Например: сравнить цены 5 конкурентов и сделать вывод": "e.g. compare prices of 5 competitors and draw a conclusion",
    "Например: Маркетолог Алиса": "e.g. Marketing Alice",
    "Например: проверяй факты, сравнивай конкурентов, пиши кратко": "e.g. check facts, compare competitors, write briefly",
    "Например: утренний дайджест": "e.g. morning digest",
    "Например: собрать новости отрасли": "e.g. collect industry news",
    "Например: краткий дайджест на 10 строк": "e.g. a short 10-line digest",
    "Поиск по клиентам, сделкам, товарам…": "Search clients, deals, products…",
    "Показать чаты ответственного": "Show chats of the assignee"
,

    "Загружаем CRM…": "Loading CRM…",
    "думает": "thinking",
    "идёт к стеллажу": "heading to the shelf",
    "идёт поговорить": "going to talk"

  };
  var PREFIX = [['Качество: ', 'Quality: '], ['Сезон: ', 'Season: '], ['Следовать за экраном: ', 'Follow screen: '],
    ['Смотрят: ', 'Viewing: '], ['Открыт офис: ', 'Office opened: '], ['Вопрос от зрителя', 'Audience question']];
  var SMALL = { 'высокое': 'high', 'среднее': 'medium', 'низкое': 'low', 'лето': 'summer', 'осень': 'autumn', 'зима': 'winter', 'вкл': 'on', 'выкл': 'off' };
  var enabled = false, observer = null, timer = null;

  var PATTERNS = [
    [/^Клиентов: (\d+) · сделок: (\d+) · сумма сделок: (.+)$/, function (m) { return 'Clients: ' + m[1] + ' · deals: ' + m[2] + ' · total: ' + m[3]; }],
    [/^Всего документов: (\d+) · реквизиты: (не заполнены|заполнены)$/, function (m) { return 'Total documents: ' + m[1] + ' · details: ' + (m[2] === 'не заполнены' ? 'not filled' : 'filled'); }],
    [/^Роль: (владелец|админ|пользователь|гость) · (.*)$/, function (m) { var r = { 'владелец': 'owner', 'админ': 'admin', 'пользователь': 'user', 'гость': 'guest' }[m[1]] || m[1]; return 'Role: ' + r + ' · ' + m[2]; }],
    [/^Основной офис · (\d+) агент(?:а|ов)?$/, function (m) { return 'Main office · ' + m[1] + ' agents'; }],
    [/^(.+?) · Основной офис$/, function (m) { return tr(m[1]) + ' · Main office'; }],
    [/^Привет\. Я (.+?) — (.+?)\. Чем помочь\?$/, function (m) { return 'Hi, I am ' + tr(m[1]) + ' — ' + tr(m[2]) + '. How can I help?'; }]
  ];
  function tr(s) {
    if (!s) return s;
    var t = String(s).trim();
    if (!t) return s;
    if (DICT[t] !== undefined) return s.replace(t, DICT[t]);
    for (var i = 0; i < PREFIX.length; i++) {
      if (t.indexOf(PREFIX[i][0]) === 0) {
        var rest = t.slice(PREFIX[i][0].length).trim();
        return s.replace(t, PREFIX[i][1] + (SMALL[rest] || rest));
      }
    }
    for (var j = 0; j < PATTERNS.length; j++) {
      var mm = t.match(PATTERNS[j][0]);
      if (mm) return s.replace(t, PATTERNS[j][1](mm));
    }
    return s;
  }
  function applyNode(n) {
    if (!n || n.nodeType !== 3) return;
    var p = n.parentNode;
    if (!p || /^(SCRIPT|STYLE|TEXTAREA)$/.test(p.nodeName)) return;
    if (n.__ru === undefined) n.__ru = n.nodeValue;
    var out = tr(n.__ru);
    if (n.nodeValue !== out) n.nodeValue = out;
  }
  function applyAttrs() {
    var els = document.querySelectorAll('[placeholder],[title],[aria-label]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.hasAttribute('placeholder')) {
        if (el.dataset.ruPh === undefined) el.dataset.ruPh = el.getAttribute('placeholder');
        var pv = tr(el.dataset.ruPh);
        if (el.getAttribute('placeholder') !== pv) el.setAttribute('placeholder', pv);
      }
      if (el.hasAttribute('title')) {
        if (el.dataset.ruTi === undefined) el.dataset.ruTi = el.getAttribute('title');
        var tv = tr(el.dataset.ruTi);
        if (el.getAttribute('title') !== tv) el.setAttribute('title', tv);
      }
      if (el.hasAttribute('aria-label')) {
        if (el.dataset.ruAl === undefined) el.dataset.ruAl = el.getAttribute('aria-label');
        var av = tr(el.dataset.ruAl);
        if (el.getAttribute('aria-label') !== av) el.setAttribute('aria-label', av);
      }
    }
  }
  function walk(root) {
    if (!document.createTreeWalker) return;
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
    var list = [];
    while (w.nextNode()) list.push(w.currentNode);
    for (var i = 0; i < list.length; i++) applyNode(list[i]);
  }
  function applyAll() {
    if (!enabled || !document.body) return;
    walk();
    applyAttrs();
  }
  function restore() {
    if (!document.body) return;
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
    while (w.nextNode()) {
      var n = w.currentNode;
      if (n.__ru !== undefined && n.nodeValue !== n.__ru) n.nodeValue = n.__ru;
    }
    var els = document.querySelectorAll('[placeholder],[title],[aria-label]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.dataset.ruPh !== undefined) el.setAttribute('placeholder', el.dataset.ruPh);
      if (el.dataset.ruTi !== undefined) el.setAttribute('title', el.dataset.ruTi);
      if (el.dataset.ruAl !== undefined) el.setAttribute('aria-label', el.dataset.ruAl);
    }
  }
  var applying = false;
  function startObs() {
    if (observer || !document.body) return;
    observer = new MutationObserver(function () {
      // Переводим сразу в microtask, до отрисовки кадра — иначе динамически
      // обновляемые строки (например, счётчики агентов) успевают мигнуть по-русски.
      if (!enabled || applying) return;
      applying = true;
      try { applyAll(); } finally { applying = false; }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  function setLang(lang) {
    enabled = lang === 'en';
    document.documentElement.lang = enabled ? 'en' : 'ru';
    if (enabled) { applyAll(); startObs(); }
    else { if (observer) { observer.disconnect(); observer = null; } restore(); }
    try { localStorage.setItem('airoom.lang', enabled ? 'en' : 'ru'); } catch (e) { /* ignore */ }
    return enabled;
  }
  window.AI_I18N = { setLang: setLang, t: tr, getLang: function () { return enabled ? 'en' : 'ru'; } };
  try {
    if (localStorage.getItem('airoom.lang') === 'en') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setLang('en'); });
      else setLang('en');
    }
  } catch (e) { /* ignore */ }
})();
