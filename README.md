# Johnny Hub

一个纯静态的个人项目快捷导航页，可部署到 GitHub Pages / Cloudflare Pages。它适合把同一服务在不同网络下的访问地址聚合到一起：在家时优先打开局域网入口，在外网时优先打开 Cloudflare Tunnel，IPv6 可用时切到 DDNSv6 直连。

## 功能

- 项目卡片自动聚合同一项目的多个网络入口
- 局域网入口，例如 `http://192.168.1.100:8080`
- Cloudflare Tunnel 域名入口，例如 `https://demo.example.com`、`https://admin.example.com/management.html`
- DDNSv6 / IPv6 备用入口，例如 `http://ddns.example.com:8080`
- 网络优先级切换：局域网、Cloudflare、DDNSv6 或全部入口
- 搜索项目名称、入口名称、描述、地址或端口
- 一键打开推荐入口、复制推荐地址
- 设置页添加 / 编辑 / 删除入口
- 基础地址配置、配置导出、恢复默认配置
- 设置页密码保护，配置保存到浏览器 `localStorage`

## 默认设置密码

```txt
admin123
```

进入设置后建议立即修改。

> 注意：这是纯前端静态站，密码只是为了防止随手打开设置页，不等于真正后端安全认证。

## 配置文件

项目默认提交 `config.example.json` 作为示例配置。真实的 `config.json` 会被 `.gitignore` 忽略，不应上传到仓库。

首次部署前可以复制一份本地配置：

```bash
cp config.example.json config.json
```

示例配置：

```json
{
  "domain": "example.com",
  "lanIPv4": "192.168.1.100",
  "lanIPv6": "ddns.example.com",
  "entries": [
    {
      "project": "Demo",
      "name": "Demo 局域网",
      "url": "http://192.168.1.100:8080",
      "type": "lan",
      "icon": "D",
      "desc": "局域网内示例项目入口。"
    }
  ]
}
```

字段说明：

- `domain`：Cloudflare Tunnel 使用的主域名
- `lanIPv4`：局域网 IPv4 直连地址
- `lanIPv6`：IPv6 / DDNSv6 直连地址，可以是域名或 IPv6 字面量
- `entries`：默认入口列表
- `entries[].project`：项目分组名。同一 `project` 的入口会显示在同一张项目卡片里；旧配置没有该字段时会根据入口名称自动推断
- `entries[].name`：入口名称
- `entries[].url`：访问地址
- `entries[].type`：入口类型，支持 `lan`、`cloud`、`ddnsv6`
- `entries[].icon`：卡片图标文字，建议 1-2 个字符
- `entries[].desc`：项目或入口描述

网页首次打开会读取 `config.json`。后续在设置页修改的内容会保存在浏览器 `localStorage`。

设置页支持“导出 config.json”，可把当前浏览器里的基础配置和入口导出成新的配置文件。

## 使用方式

1. 打开页面后先选择当前网络优先级。
2. 使用搜索框快速过滤项目，按 `/` 可以直接聚焦搜索。
3. 每张项目卡片会把选中网络类型排在前面，并把它设为推荐入口。
4. 点击“打开推荐入口”跳转，或点击“复制地址”复制当前推荐入口。
5. 进入“管理入口”可以维护基础地址、项目分组和各网络入口。

## 本地预览

直接打开 `index.html` 即可。

也可以用 Python 起一个静态服务：

```bash
python3 -m http.server 8080
```

然后访问：

```txt
http://127.0.0.1:8080
```

## GitHub Pages 部署

1. 新建 GitHub 仓库
2. 上传这些文件：
   - `index.html`
   - `styles.css`
   - `app.js`
   - `config.example.json`
   - `README.md`
3. 仓库 Settings → Pages
4. Source 选择 `Deploy from a branch`
5. Branch 选择 `main` / `/root`
6. 保存后等待部署完成

## Cloudflare Pages 部署

1. 登录 Cloudflare
2. Workers & Pages → Create application → Pages
3. 连接 GitHub 仓库
4. 构建命令留空
5. 输出目录填 `/` 或留空
6. 部署即可

## 重置本地配置

已打开过网页的浏览器会优先读取 `localStorage`。如果想重新加载 `config.json` 中的默认值，可以在设置页点击“恢复默认”。
