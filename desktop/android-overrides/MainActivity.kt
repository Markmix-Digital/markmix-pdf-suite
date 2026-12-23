package __PACKAGE__

import android.os.Bundle
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import android.content.res.Configuration

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Keep the app clear of the status bar, the navigation bar, notches and the keyboard,
    // so the header and buttons are never hidden behind them.
    val root = findViewById<android.view.View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
      val b = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime()
      )
      v.setPadding(b.left, b.top, b.right, b.bottom)
      WindowInsetsCompat.CONSUMED
    }
    // The strips behind the status and navigation bars match the page (light or dark mode).
    root.setBackgroundColor(pageColor())
    val bars = WindowInsetsControllerCompat(window, root)
    bars.isAppearanceLightStatusBars = !night()
    bars.isAppearanceLightNavigationBars = !night()
  }

  private fun night() =
    (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
  private fun pageColor() = if (night()) 0xFF0F0B1F.toInt() else 0xFFF7F6FB.toInt()

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    // Android's "font size" setting would otherwise enlarge the text without the layout, which breaks the pages.
    // Allow a little enlargement for readability but never more than the layout can hold.
    val scale = resources.configuration.fontScale
    webView.settings.textZoom = (100 * scale.coerceIn(1.0f, 1.15f)).toInt()
    webView.settings.useWideViewPort = true
    webView.settings.loadWithOverviewMode = false
    webView.settings.setSupportZoom(false)
    webView.settings.builtInZoomControls = false
    webView.settings.displayZoomControls = false
    webView.isVerticalScrollBarEnabled = false
    webView.overScrollMode = android.view.View.OVER_SCROLL_NEVER
    webView.setBackgroundColor(pageColor())
  }
}
