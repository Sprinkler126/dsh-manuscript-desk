---
cssclass: manuscript-overview
---

# 审稿工作台总览

## 进行中稿件（按截止日期）

```dataview
TABLE
  manuscript_id AS "稿号",
  title AS "标题",
  authors AS "作者",
  status AS "状态",
  due AS "截止日期",
  length(emails) AS "关联邮件"
FROM "Manuscripts"
WHERE type = "manuscript" AND status != "录用" AND status != "退稿"
SORT due ASC
```

## 状态分布

```dataview
TABLE rows.file.link AS "稿件"
FROM "Manuscripts"
WHERE type = "manuscript"
GROUP BY status
```

## 超期外审

```dataview
TABLE
  manuscript_id AS "稿号",
  title AS "标题",
  due AS "外审截止"
FROM "Manuscripts"
WHERE type = "manuscript" AND status = "外审" AND due < date(today)
SORT due ASC
```

## 全部稿件

```dataview
TABLE
  manuscript_id AS "稿号",
  title AS "标题",
  status AS "状态",
  due AS "截止",
  length(emails) AS "邮件数"
FROM "Manuscripts"
WHERE type = "manuscript"
SORT file.mtime DESC
```
