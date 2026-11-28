<script setup lang="ts">
import {
  ArrowUpRight,
  Ban,
  Braces,
  Check,
  Cookie,
  FileArchive,
  FileCode2,
  Fingerprint,
  GitCommitHorizontal,
  KeyRound,
  LockKeyhole,
  PackageOpen,
  ScanSearch,
  ShieldCheck,
  TerminalSquare,
} from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import GithubMark from '@/components/icons/GithubMark.vue'

const repoUrl = 'https://github.com/voidcatcn/void_gh_speed_up'

const controls = [
  {
    icon: ScanSearch,
    title: '精确路径语法',
    text: '不是域名转发器：每条 GitHub 路径都经过 archive、release、blob、gist 或 API 专属规则校验。',
  },
  {
    icon: Ban,
    title: '方法与正文限制',
    text: '仅允许 GET、HEAD、OPTIONS；不读取请求正文，不支持上传、删除或任意 API 写入。',
  },
  {
    icon: Cookie,
    title: '凭据零透传',
    text: '客户端 Cookie、Authorization 与敏感请求头不会发往 GitHub；下载链路不注入任何用户凭据。',
  },
  {
    icon: Fingerprint,
    title: '重定向再验证',
    text: '每次跳转都重新校验 HTTPS、端口、账号信息与完整主机白名单，最多 5 跳。',
  },
  {
    icon: LockKeyhole,
    title: '强制附件响应',
    text: '下载响应设置 Content-Disposition: attachment、nosniff 与沙箱 CSP，避免同源内容执行。',
  },
  {
    icon: KeyRound,
    title: 'Token 不出后端',
    text: '可选 GitHub Token 只用于 Release API 聚合；公开仓库检查通过后才读取，浏览器永远看不到它。',
  },
]

const supported = [
  { icon: FileArchive, title: '源码归档', sample: '/archive/{ref}.zip' },
  { icon: PackageOpen, title: 'Release 资产', sample: '/releases/download/{tag}/{file}' },
  { icon: GitCommitHorizontal, title: 'Commit 文件', sample: '/blob/{ref}/{path}' },
  { icon: FileCode2, title: 'Gist Raw', sample: 'gist.githubusercontent.com/voidcatcn/.../raw/...' },
  { icon: Braces, title: '公开 API', sample: '/repos/{owner}/{repo}' },
]
</script>

<template>
  <section id="security" class="section-shell scroll-mt-24">
    <div class="section-heading">
      <div>
        <div class="section-kicker"><ShieldCheck class="size-3.5" /> SECURITY BOUNDARY</div>
        <h2 class="section-title">安全不是选项，是入口本身。</h2>
        <p class="section-copy">
          这个代理只认识 GitHub 下载语法。未知主机、模糊路径、凭据透传和开放重定向，都在进入上游前被拒绝。
        </p>
      </div>
      <Badge variant="success" class="hidden sm:inline-flex">
        <ShieldCheck class="size-3" />
        DEFAULT DENY
      </Badge>
    </div>

    <div class="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
      <div class="security-console overflow-hidden rounded-[1.5rem] border border-white/[0.08] bg-[#080d11]/85">
        <div class="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <div class="flex items-center gap-2">
            <span class="size-2 rounded-full bg-red-400/70" />
            <span class="size-2 rounded-full bg-amber-300/70" />
            <span class="size-2 rounded-full bg-emerald-300/70" />
          </div>
          <span class="font-mono text-[10px] text-muted-foreground">allowlist.ts</span>
        </div>

        <div class="space-y-2 p-5 font-mono text-[11px] leading-6">
          <p class="text-muted-foreground">// accepted GitHub surface</p>
          <p><span class="text-sky-300">const</span> <span class="text-foreground">HOSTS</span> = [</p>
          <p class="pl-4"><span class="text-primary">'github.com'</span>,</p>
          <p class="pl-4"><span class="text-primary">'gist.githubusercontent.com'</span>,</p>
          <p class="pl-4"><span class="text-primary">'api.github.com'</span>,</p>
          <p>]</p>
          <p class="pt-2"><span class="text-sky-300">const</span> <span class="text-foreground">METHODS</span> = [<span class="text-primary">'GET'</span>, <span class="text-primary">'HEAD'</span>]</p>
          <p class="pt-2 text-muted-foreground">// everything else</p>
          <p><span class="text-red-300">throw</span> new <span class="text-secondary-foreground">SecurityError</span>()</p>
        </div>

        <div class="border-t border-white/[0.07] p-5">
          <div class="flex items-center gap-2 text-[10px] font-bold tracking-[0.14em] text-primary">
            <TerminalSquare class="size-3.5" />
            PUBLIC INPUT EXAMPLES
          </div>
          <div class="mt-4 space-y-2">
            <div v-for="item in supported" :key="item.title" class="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <component :is="item.icon" class="size-3.5 shrink-0 text-primary/80" />
              <span class="w-20 shrink-0 text-[10px] font-semibold text-foreground">{{ item.title }}</span>
              <code class="min-w-0 truncate text-[10px] text-muted-foreground">{{ item.sample }}</code>
            </div>
          </div>
        </div>
      </div>

      <div class="grid gap-3 sm:grid-cols-2">
        <article v-for="control in controls" :key="control.title" class="security-card">
          <div class="grid size-9 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-primary">
            <component :is="control.icon" class="size-4" />
          </div>
          <h3 class="mt-4 text-sm font-semibold text-foreground">{{ control.title }}</h3>
          <p class="mt-2 text-xs leading-6 text-muted-foreground">{{ control.text }}</p>
        </article>
      </div>
    </div>

    <div class="mt-4 grid gap-4 lg:grid-cols-[1fr_auto]">
      <div class="flex items-start gap-3 rounded-2xl border border-primary/15 bg-primary/[0.045] p-5">
        <ShieldCheck class="mt-0.5 size-5 shrink-0 text-primary" />
        <div>
          <p class="text-sm font-semibold text-foreground">再垫一层 Cloudflare WAF</p>
          <p class="mt-2 max-w-3xl text-xs leading-6 text-muted-foreground">
            Worker 内置按 IP 限流，生产环境仍建议在 Cloudflare WAF 添加针对 <code class="inline-code">/gh/*</code> 的区域限流与 Bot Fight Mode，作为账号级最后防线。
          </p>
        </div>
      </div>
      <a
        :href="repoUrl"
        target="_blank"
        rel="noopener noreferrer"
        :class="cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'justify-center')"
      >
        <GithubMark />
        审阅源码
        <ArrowUpRight />
      </a>
    </div>

    <div class="mt-8 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
      <div class="security-proof"><Check class="size-3.5 text-primary" />HTTPS only</div>
      <div class="security-proof"><Check class="size-3.5 text-primary" />No open proxy</div>
      <div class="security-proof"><Check class="size-3.5 text-primary" />No credential relay</div>
      <div class="security-proof"><Check class="size-3.5 text-primary" />No inline execution</div>
    </div>
  </section>
</template>
