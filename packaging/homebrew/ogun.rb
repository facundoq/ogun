class Ogun < Formula
  desc "100% local, offline-first developer & media multitool powered by Rust"
  homepage "https://github.com/ogun-dev/ogun"
  version "0.3.0"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/ogun-dev/ogun/releases/download/v#{version}/ogun-aarch64-apple-darwin.tar.gz"
      sha256 "REPLACE_WITH_MACOS_ARM64_SHA256"
    end
    on_intel do
      url "https://github.com/ogun-dev/ogun/releases/download/v#{version}/ogun-x86_64-apple-darwin.tar.gz"
      sha256 "REPLACE_WITH_MACOS_X64_SHA256"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/ogun-dev/ogun/releases/download/v#{version}/ogun-aarch64-unknown-linux-gnu.tar.gz"
      sha256 "REPLACE_WITH_LINUX_ARM64_SHA256"
    end
    on_intel do
      url "https://github.com/ogun-dev/ogun/releases/download/v#{version}/ogun-x86_64-unknown-linux-gnu.tar.gz"
      sha256 "REPLACE_WITH_LINUX_X64_SHA256"
    end
  end

  def install
    bin.install "ogun"
  end

  test do
    assert_match "ogun", shell_output("#{bin}/ogun --help")
    assert_match "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9",
      pipe_output("#{bin}/ogun crypto hash - --algo sha256", "hello world")
  end
end
