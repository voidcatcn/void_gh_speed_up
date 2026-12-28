<script setup lang="ts">
import { watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { Toaster } from 'vue-sonner'
import ArchitectureSection from '@/components/site/ArchitectureSection.vue'
import DirectDownloadVerification from '@/components/site/DirectDownloadVerification.vue'
import HeroSection from '@/components/site/HeroSection.vue'
import ProxyWorkbench from '@/components/site/ProxyWorkbench.vue'
import SecuritySection from '@/components/site/SecuritySection.vue'
import SiteFooter from '@/components/site/SiteFooter.vue'
import SiteHeader from '@/components/site/SiteHeader.vue'
import { resolveDirectDownloadTarget } from '@/lib/direct-download'

const { locale, t } = useI18n()
const directDownload = resolveDirectDownloadTarget(window.location.pathname, window.location.search)

watchEffect(() => {
  document.documentElement.lang = locale.value
  document.title = directDownload
    ? `${directDownload.fileName} · ${t('verification.directTitle')}`
    : t('meta.title')
  document
    .querySelector('meta[name="description"]')
    ?.setAttribute('content', directDownload ? t('verification.directDescription') : t('meta.description'))
})
</script>

<template>
  <DirectDownloadVerification
    v-if="directDownload"
    :proxy-path="directDownload.proxyPath"
    :file-name="directDownload.fileName"
  />

  <div v-else class="site-shell min-h-screen overflow-x-hidden">
    <a href="#workbench" class="skip-link">{{ t('skipLink') }}</a>
    <div class="ambient ambient-one" aria-hidden="true" />
    <div class="ambient ambient-two" aria-hidden="true" />
    <div class="ambient ambient-three" aria-hidden="true" />

    <SiteHeader />
    <main>
      <HeroSection />
      <ProxyWorkbench />
      <ArchitectureSection />
      <SecuritySection />
    </main>
    <SiteFooter />
  </div>

  <Toaster
    theme="dark"
    position="bottom-right"
    :toast-options="{
      style: {
        background: '#101820',
        color: '#f3f7f5',
        border: '1px solid rgba(255,255,255,.1)',
      },
    }"
  />
</template>
