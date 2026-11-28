<script setup lang="ts">
import { Toaster } from 'vue-sonner'
import ArchitectureSection from '@/components/site/ArchitectureSection.vue'
import HeroSection from '@/components/site/HeroSection.vue'
import ProxyWorkbench from '@/components/site/ProxyWorkbench.vue'
import SecuritySection from '@/components/site/SecuritySection.vue'
import SiteFooter from '@/components/site/SiteFooter.vue'
import SiteHeader from '@/components/site/SiteHeader.vue'
</script>

<template>
  <div class="site-shell min-h-screen overflow-x-hidden">
    <a href="#workbench" class="skip-link">跳到下载工作台</a>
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
  </div>
</template>
