plugins {
    kotlin("jvm") version "2.4.21"
    application
}

repositories { mavenCentral() }

dependencies {
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")
    implementation("com.google.protobuf:protobuf-java:4.36.2")
    implementation("org.xerial:sqlite-jdbc:3.55.0.0")
}

sourceSets.main { java.srcDir("../build/java") }

kotlin {
    compilerOptions.allWarningsAsErrors.set(true)
    sourceSets.main { kotlin.srcDir("../../../examples/receipt/generated") }
}

application {
    mainClass.set("MainKt")
    applicationDefaultJvmArgs = listOf("--enable-native-access=ALL-UNNAMED")
}
