# Завдання 1. Аналітична платформа для музичного стрімінгового сервісу

## Налаштування оточення:

1. Створити та активувати віртуальне середовище

    **Windows (PowerShell):**
    ```bash
    python -m venv .venv
    .\.venv\Scripts\Activate.ps1
    ```

    **Windows (CMD):**
    ```bash
    python -m venv .venv
    .venv\Scripts\activate.bat
    ```

    **Linux / macOS:**
    ```bash
    python3 -m venv .venv
    source .venv/bin/activate
    ```

2. Встановити залежності:
   ```bash
   pip install -r requirements.txt
   ```

3. Створіть файл `.env` у кореневій директорії проєкту та додайте рядок із параметрами підключення:
   ```
   MONGO_URI=mongodb+srv://user:password@cluster.mongodb.net/
   ```

4. Завантажте файл `dataset.csv` ([Spotify Tracks Dataset](https://www.kaggle.com/datasets/maharshipandya/-spotify-tracks-dataset)) та розмістіть його в кореневій директорії проєкту.

5. Завантажити сирі дані:
   ```bash
   python scripts/01_load_data.py
   ```

6. Трансформувати схему:
   ```bash
   mongosh "$MONGO_URI" --file scripts/02_transform.js
   ```

## Схема даних
Кожен документ колекції `tracks` описує один трек у межах одного жанру. Він містить метадані на верхньому рівні, масив виконавців, вкладений об'єкт з аудіохарактеристиками та два обчислені поля.

Приклад документа в JSON:

```javascript
{
  _id: ObjectId('6b258b3a494fd54a039762d2'),
  track_id: '5SuOikwiRyPMVoIQDJUgSV',
  album_name: 'Comedy',
  track_name: 'Comedy',
  popularity: 73,
  duration_ms: 230666,
  explicit: false,
  track_genre: 'acoustic',
  artists: [
    'Gen Hoshino'
  ],
  audio_features: {
    danceability: 0.676,
    energy: 0.461,
    loudness: -6.746,
    speechiness: 0.143,
    acousticness: 0.0322,
    instrumentalness: 0.00000101,
    liveness: 0.358,
    valence: 0.715,
    tempo: 87.917,
    key: 1,
    mode: 0,
    time_signature: 4
  },
  duration_sec: 230.7,
  popularity_tier: 'high'
}
```

## Частина 1 — Завантаження даних та проєктування схеми

### Результати

#### 1.1. Завантаження сирих даних
![Результат завантаження](screenshots/screenshot1.png)

#### 1.2. Трансформація схеми через Aggregation Pipeline

![Результат трансформації](screenshots/screenshot2.png)

### Відповіді на теоретичні питання

#### 1. Чому аудіо-характеристики винесені в окремий об’єкт `audio_features`, а не зберігаються плоско? Коли таке вкладення вигідне, а коли створює проблеми?

`audio_features` містить 12 полів які одне й те саме - звучання треку. Вкладення відокремлює їх від метаданих (назва, альбом, жанр, популярність). Це рішення про структуру, а не про швидкість: MongoDB у будь-якому разі читає з диска весь документ.

**Переваги**
* Поля використовують разом, тому їх можна отримати або прибрати одним запитом.
* Зв’язок 1:1 не потребує окремої колекції та $lookup.
* Вкладені назви, такі як `audio_features.key`, також допомагають уникнути конфліктів і неоднозначності.

**Недоліки**
* Індекси. Для вкладених полів потрібен окремий індекс: createIndex({ "audio_features.energy": 1 }). Він працює так само швидко, як індекс плоского поля.
* Експорт. Для CSV, SQL чи pandas вкладену структуру зазвичай потрібно розгортати.

#### 2. Чому виконавці зберігаються як масив, а не як рядок? Які запити стають простішими?

Трек може мати кількох виконавців, тож це список значень. Рядок "ArtistA;ArtistB" для бази є одним суцільним значенням, а в масиві ["ArtistA", "ArtistB"] вона бачить кожного артиста окремо.

**Переваги**
* Індекс. createIndex({ artists: 1 }) автоматично стає multikey-індексом, тобто індексує кожного артиста окремо. Regex без прив'язки до початку рядка змушує переглядати весь індекс або колекцію.
* Агрегація. Статистику за артистами легко порахувати через $unwind

## Частина 2 — Запити до даних

### Завдання 1. Треки для вечірки

![Треки для вечірки](screenshots/screenshot3.png)

### Завдання 2. Виконавці, у яких усі треки популярні

![Виконавці із популярними треками](screenshots/screenshot4.png)

### Завдання 3. Нетипові треки

![Нетипові треки](screenshots/screenshot5.png)

### Завдання 4: Треки для фонової роботи

![Треки для фонової роботи](screenshots/screenshot6.png)

## Частина 3 — Індекси та оптимізація

### Завдання 1. Аналіз запиту та індексація

Створений індекс:

`{ track_genre: 1, popularity: -1, "audio_features.danceability": 1 }`

#### Що змінилося в плані виконання?

| Показник | До індексу | Після індексу |
|---|---|---|
| Стадії плану | `COLLSCAN` → `SORT` | `IXSCAN` → `FETCH` |
| `nReturned` | 354 | 354 |
| `totalKeysExamined` | 0 | 412 |
| `totalDocsExamined` | 113999 | 354 |
| `executionTimeMillis` | 136 | 2 |

Без індексу MongoDB переглядала всі 113999 документів (`COLLSCAN`), а потім
сортувала знайдені в пам'яті (`SORT`). З індексом вона знаходить потрібні ключі
(`IXSCAN`) і читає лише 354 відповідні документи (`FETCH`).

Стадія `SORT` зникла, бо в межах одного жанру ключі індексу вже впорядковані
за `popularity`. Кількість результатів не змінилася, а час виконання
зменшився зі 136 до 2 мс.

#### Як зрозуміти, що індекс використовується?

- У плані є стадія `IXSCAN` замість `COLLSCAN`.
- `indexName`: `genre_popularity_danceability`, тобто назва створеного індексу.
- `totalKeysExamined`: 412. Значення більше за 0, отже читалися ключі індексу.
- `totalDocsExamined` = `nReturned` = 354: зайві документи не читалися.
- `indexBounds` показує межі пошуку в індексі: `track_genre: ["pop", "pop"]`,
  `audio_features.danceability: [0.7, inf]`.

![Аналіз запиту та індексація](screenshots/screenshot7.png)

### Завдання 2. Індекс для інших полів

Створений індекс:

`{ explicit: 1, "audio_features.instrumentalness": 1, "audio_features.speechiness": 1 }`

Першим стоїть поле з точним збігом (`explicit`), далі поля з діапазонами.

| Показник | До індексу | Після індексу |
|---|---|---|
| Стадії плану | `COLLSCAN` | `IXSCAN` → `FETCH` |
| `nReturned` | 16141 | 16141 |
| `totalKeysExamined` | 0 | 16603 |
| `totalDocsExamined` | 113999 | 16141 |
| `executionTimeMillis` | 116 | 37 |

Індекс використовується: у плані є стадія `IXSCAN`, `indexName` дорівнює
`explicit_instrumentalness_speechiness`, а `indexBounds` містить межі для всіх
трьох полів. MongoDB прочитала лише ті документи, що відповідають умові
(`totalDocsExamined` = `nReturned`), і запит виконався приблизно втричі швидше.

Виграш менший, ніж у завданні 1, бо запит повертає близько 14% колекції,
і ці документи все одно потрібно прочитати.

![Аналіз запиту та індексація](screenshots/screenshot8.png)
