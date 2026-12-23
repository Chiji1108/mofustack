plugins {
    kotlin("jvm") version "2.4.21"
    kotlin("plugin.serialization") version "2.4.21" apply false
    application
}

repositories { mavenCentral() }

val mode = providers.gradleProperty("mode").orElse("conformance").get()
layout.buildDirectory.set(layout.projectDirectory.dir("../../../.build/kotlin/$mode"))

// Finding serializers by type needs the plugin. Every other mode checks that the models compile without it.
if (mode == "conformance") apply(plugin = "org.jetbrains.kotlin.plugin.serialization")

dependencies {
    if (mode !in listOf("direct", "measure", "guide", "brands", "values", "reactions", "sizeText", "sizeEmoji")) implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")
}

kotlin {
    compilerOptions.allWarningsAsErrors.set(true)
    sourceSets.main {
        when (mode) {
            "profile" -> kotlin.setSrcDirs(listOf("../../../examples/profile/native", "../../../examples/profile/generated"))
            "brands" -> kotlin.setSrcDirs(listOf("../../compile-fail", "../../../examples/workshop/generated"))
            "guide" -> kotlin.setSrcDirs(listOf("../../../.build/direct/guide"))
            "measure" -> kotlin.setSrcDirs(listOf("../../bench", "../../../examples/workshop/generated"))
            "sizeText", "sizeEmoji" -> kotlin.setSrcDirs(listOf("../../../.build/payloads/$mode"))
            "features" -> kotlin.setSrcDirs(listOf("../../../.build/features/kotlin"))
            "reactions" -> kotlin.setSrcDirs(listOf("../../../examples/reactions/native", "../../../.build/conformance/reactions"))
            "values" -> kotlin.setSrcDirs(listOf("../../../examples/receipt/native", "../../../.build/conformance/plain"))
            "direct" -> kotlin.setSrcDirs(listOf("../../direct", "../../../examples/workshop/generated"))
            "workshop" -> kotlin.setSrcDirs(listOf("../../direct", "../../../.build/conformance/generated"))
            "conformance" -> kotlin.srcDir("../../../.build/conformance/generated")
            else -> error("Unknown test mode $mode")
        }
    }
}

application { mainClass.set("MainKt") }
