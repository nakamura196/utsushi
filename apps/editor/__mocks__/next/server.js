// Mock for next/server
export class NextRequest {
  constructor(url, init) {
    this.url = url
    this.method = init?.method || 'GET'
    this.headers = new Headers(init?.headers || {})
    this.nextUrl = new URL(url)
  }
}

export class NextResponse {
  constructor(body, init) {
    this._body = body
    this.status = init?.status || 200
    this.statusText = init?.statusText || 'OK'
    this.headers = new Headers(init?.headers || {})
  }
  
  async json() {
    return this._body
  }
  
  static json(body, init) {
    return new NextResponse(body, init)
  }
}