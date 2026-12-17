# EDC Thailand 2026 · 普吉岛舞台地图

12 月 18–20 日 Rhythm Park 非官方离线助手。全部时间按泰国当地时间（UTC+7）显示，演出按官方排期推算，临时变动以现场公告为准。

## 到场前

用 Safari 打开已部署的 HTTPS 网址，通过分享菜单添加到主屏幕。从主屏幕联网打开，等右上角显示「离线可用」，收藏演出后开飞行模式重开验证。收藏只存在当前浏览器或主屏幕应用的本地存储中，清除站点数据会丢失。不同入口可能不共享数据。

- **地图**　点卡片图标可隐藏或显示演出卡片。点舞台查看下一场和全天演出，轻触爱心收藏。双指缩放，拖动平移，用准星复位。圆点表示舞台，引线连接演出卡片。舞台与设施参考[十二月场转载图](https://jonlauuu.github.io/edc-thailand-2026/#map)，详见[地图来源与校准](#地图来源与校准)。
- **设施**　点击日期旁的「设施」，按类别多选或清空。首次默认关闭，选择保存在本机，开启后自动收起演出卡片。数字表示聚合点内的设施数量，色环对应所选类别。点数字放大，点单个图标查看类别。
- **时间表**　横滑查看六舞台，绿线表示所选时间。点演出跳到地图对应舞台。日期按演出日归属，午夜后的时钟显示实际日历日期。
- **我的行程**　按开演时间排序，倒计时以真实时钟为准。重叠场次都会标记冲突，首尾相接可以连续收藏。
- 点地图左下角「时间轴」展开或收起滑杆，拖动可逐分钟预览。「回到现在」恢复自动校时。开场前默认预览第一场，闭幕后仍可回看。右上角信息按钮可查数据核对时间和手动检查应用更新。更新来自部署站点，主办方改表后需要维护者重新导入并部署。

## 现场 GPS 校准

1. 出发前从将要使用的浏览器或主屏幕入口联网打开一次，确认「离线可用」。使用同一入口采集和同步。不要使用隐私浏览。
2. 点顶部「GPS 校准」选择地标，或点舞台详情的「采集此舞台 GPS」。小图圆点是图面参考点，未显示手机位置。优先选能明确辨认的路口、折点、入口，分散覆盖场地。请留在安全、允许通行的位置。
3. 站定后点「开始采集」，允许精确定位。每轮最多 30 秒，可提前停止。点「保存此点」保存这轮手机报告精度最佳的一次读数。建议尽量达到 ±10 米，重复测量，舞台点注明相对护栏、舞台中心的方向和距离。精度是设备估计值。关闭面板或切到后台会停止采集，未保存的点关闭后会丢失。断网时能否获得新读数取决于设备和环境。
4. 记录通过 IndexedDB 保存在本机，支持逐条删除。若提示无法写入，请在退出前立即导出。点击「导出 JSON」保存到文件，支持系统文件分享的设备还可点「分享」。清理网站数据或浏览器回收存储可能导致记录丢失，建议分批备份。

文件包含精确经纬度、UTC 采集时间、水平精度（米）、有效读数数目、备注、点位 ID 和底图像素坐标。仅私下发给可信的校准人员，勿提交到公开仓库。导出是备用方式，已加入共采的设备无需手动发送文件。

### 多人共采与隐私

点「开启校准」可加入多人共采。未设置时，首次保存也可选「加入共采」或「仅存本机」。加入后仅同步新保存且通过范围和精度校验的记录，既有本机记录不会补传。关闭共采会停止本轮定位并取消未发送项。已提交的数据不撤回，删除本机副本也不会删除云端数据。

采集点先写入 IndexedDB，网络恢复、回到前台和重开应用时自动补传。失败会延时重试。iPhone 关闭应用期间不能保证后台运行，请在联网时打开一次，确认「待上传」归零再清理浏览器数据。

[接口](server/worker.js) 只接受提交，不提供公开查询。发送点位 ID、经纬度、精度、随机记录码和按点位区分的随机贡献码。备注、采集时间和行程保留在本机。应用不把 IP 写入 D1。限流和平台日志由 Cloudflare 处理。业务库无自动到期，维护者每次完成校准整理后清理该批原始记录。平台恢复备份可能保留更久。

### 维护者整理

使用有 D1 权限的账户在私有终端运行。先检查[质量规则](src/quality.js)和[汇总脚本](scripts/quality.js)，勿将原始坐标或未核验的汇总提交到仓库。

```sh
npx wrangler d1 execute edc-phuket-dec26-survey --remote --json --command 'SELECT seq,point,contributor,lat,lng,accuracy FROM samples ORDER BY seq LIMIT 5000' | node scripts/quality.js
```

场地外围矩形之外、报告精度超过 30 米的点仅存本机。15 到 30 米的读数仅供人工核对。汇总按点位和贡献码取中位数，减少单设备重复采样的影响。1 到 4 个有效贡献码标为 manual，5 个起按距离中位数和绝对偏差筛查，分散时标记 dispersed。review 仍需独立检查点验证。贡献码不能证明人数或真伪，清除本机数据会产生新码。结果不会自动替换线上地图。

确认整批已复核并保存必要的校准结果后，在 D1 控制台将下式中的 N 换成本批脚本输出的截止序号，执行 `DELETE FROM samples WHERE seq <= N`。新到记录会保留。超过 5000 条时分批复核，同一地标跨批次需要合并判断。没有定时清理或客户端撤回接口。

## 本地运行

使用 Node.js 24、npm 和 Python 3（仅导入需要）。安装依赖后，开发模式用 `npm run dev`，不注册离线缓存。按项目规范每次构建前递增补丁版本，在 [CHANGELOG](CHANGELOG.md) 记录该版本变更。

```sh
npm ci
npm test
npm version patch --no-git-tag-version
# 将未发布变更归入上面生成的版本
npm run build
npm run preview -- --host 127.0.0.1 --strictPort
```

在本机访问 [生产预览](http://127.0.0.1:4173/)。已有 dist 时只需最后一条命令。不要直接双击 HTML。手机访问电脑的局域网 HTTP 地址无法可靠启用 Service Worker，需要受信任的 HTTPS。

保持预览运行，在另一终端执行以下回归测试。Chrome 使用本机稳定版，WebKit 使用 Playwright 浏览器及对应 Linux 依赖。截图保存在 .local/。WebKit 模拟不能替代 iPhone 实机测试。

```sh
npm run e2e
node tests/survey.js
npx playwright install webkit
ENGINE=webkit npm run e2e
ENGINE=webkit node tests/survey.js
node tests/update.js
TEST_URL=http://127.0.0.1:4173/ node tests/sync.js
TEST_URL=http://127.0.0.1:4173/ ENGINE=webkit node tests/sync.js
```

## 更新排期

官方来源为 [周五](https://thailand.edc.com/en/set-times/day-1/)、[周六](https://thailand.edc.com/en/set-times/day-2/) 和 [周日](https://thailand.edc.com/en/set-times/day-3/)。同时下载英文与默认入口，确保抓取成功再导入。

```sh
mkdir -p .local
for i in 1 2 3; do
  curl -fsSL "https://thailand.edc.com/en/set-times/day-$i/" -o ".local/en$i.html" || exit 1
  curl -fsSL "https://thailand.edc.com/set-times/day-$i/" -o ".local/$i.html" || exit 1
done
python3 scripts/import.py
npm test
git diff -- src/schedule.json
```

[导入脚本](scripts/import.py) 用官网场次 ID 关联收藏。此版官网时间戳的 UTC 字段直接对应页面当地钟面，脚本先核对 Full Schedule 的可见时间，再写入 +07:00。若网页结构、场次数或跨日样例变化，先人工对照来源，确认后再调整 [校验测试](tests/data.test.js)。[排期](src/schedule.json) 在构建时打包，区间采用左闭右开。

## 地图来源与校准

[场地示意图](public/venue.svg) 为独立绘制。参考图标有 December 18+19+20、Rhythm Park 和六个舞台，与[官方场次](https://thailand.edc.com/en/guide/hours-info/)相符。尚未核实主办方原帖及原图再发布授权，仓库不包含转载图。道路、入口和接驳区仅作相对方位参考，不能据此导航、估算距离或寻找紧急出口。以现场指引为准。

横竖屏共用[地图配置](src/map.json)。0.1.13 起按两张用户提供的卫星截图核对路网，用下述带坐标影像补齐范围并定标。北向上，取 1440 × 970 影像中左上角 (450, 110) 起的 920 × 700 区域，横纵使用同一比例。SVG 保留原影像坐标，应用中的点位以裁切区域左上角为原点。道路中心线、广场及地块外缘由人工估读，线宽为显示需要调整。细线为支路，图面轮廓不代表活动围栏，Power Path 暂按接驳区西侧道路标注。

六舞台与[设施点位](src/facilities.json) 按活动参考图中所在分区、路口、道路两侧及相邻图标的关系重新估放。boomboxSTAGE 取中央广场入口内侧，接驳区和闸口位置待核实。公共厕所和 VIP 厕所分别显示，酒吧、餐饮只标普通图例。临时设施无法从卫星影像确认，所有点位均未经实测或主办方复核。演出卡片按屏幕单独排布，不参与定位。

更换底图前先核实许可。将图片放入 public/，更新 image、width、height、source 和按 stages 顺序排列的 anchors。用左上角原点的横纵像素分别除以宽高得到归一化坐标。Leaflet CRS.Simple 的坐标为 [(1-y)×H, x×W]。同步核对测试中的图标中心、来源说明和离线故障测试路径。保留 [Leaflet 许可](public/leaflet-license.txt)。

### GPS 校准状态

打开页面默认请求定位权限，前台以蓝点显示图内的大致位置，后台停止定位。实时位置仅在本机显示，不保存或上传。[EDMDb](https://edmdb.net/venues/rhythm-park) 和 [Time Out](https://www.timeout.com/phuket/music/see-photos-rhythm-park-edc-thailand) 的场馆标记相距约 22 米，只适合查找场馆，不能当作同一个精确的场内控制点。

定位使用 [Esri World Imagery 卫星影像](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=98.303,8.003,98.315,8.011&bboxSR=4326&imageSR=3857&size=1440,970&format=jpg&f=image)（Vantor，2026-04-26，中心位置元数据标称精度 8.47 米）的 Web Mercator 范围。将 GPS 经纬度投影至 EPSG:3857，按配置中的左上角和每像素投影米数换算为图内坐标。场地附近每像素约合地面 0.92 米。历史导出保留当时的底图尺寸和像素坐标，跨版本核对请用点位 ID 和经纬度。旧图的约 35 米拟合误差不适用于新图。实际误差仍需用现场独立检查点验证。

## Cloudflare Workers 与 D1

用 `npx wrangler d1 execute edc-phuket-dec26-survey --local --file server/schema.sql` 初始化本地模拟库，构建后执行 `npx wrangler dev --local` 运行含上传接口的开发服务。Vite 预览只提供静态文件。新环境需创建独立 D1 库，通过[建表脚本](server/schema.sql)初始化并更新 DB 绑定，禁止在测试时混入真实采集数据。

[生产站点](https://edc-thailand-map.loke-duan.workers.dev/) 已通过 Workers Builds 连接本仓库。推送到 `main` 会在仓库根目录运行 `npm run build`，通过测试并生成 dist/ 后运行 `npx wrangler deploy`。无需提交 dist/，也无需将 Cloudflare 令牌写入仓库。含文档的推送同样会触发构建，推送前按项目规范更新版本与 [CHANGELOG](CHANGELOG.md)。

在 Cloudflare 的 edc-thailand-map 项目中查看 Builds 日志，核对提交与部署结果。关闭自动构建后，推送不会更新生产站点。仅在需要手动部署且已获授权时，从已验证的构建目录所在项目根目录运行 `npx wrangler deploy`。参见 [Workers 构建分支说明](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) 和[静态资源配置](wrangler.jsonc)。

不要在构建后改写静态资源或开启会改写 HTML 的优化。构建脚本为每个资源生成 SHA-256 摘要，全量通过后才激活新版。部署后通过 HTTPS 验证离线标志、断网重开和收藏恢复。
